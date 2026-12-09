import prisma from "@mirlo/prisma";
import { Prisma } from "@mirlo/prisma/client";
import { Job } from "bullmq";
import bytes from "bytes";

import {
  generateAlbumQueue,
  startGeneratingZip,
  zipJobId,
} from "../queues/album-queue";
import {
  addCoordinatorTick,
  CoordinateCatalogExportData,
} from "../queues/catalog-export-queue";
import { sendMailQueue } from "../queues/send-mail-queue";
import { buildCatalogExportFiles } from "../utils/artistExport";
import { CATALOG_EXPORT_ARCHIVE_LIFETIME_MS } from "../utils/catalogExport";
import {
  assembleArchive,
  storeEntriesAsZip,
} from "../utils/catalogExportArchive";
import { getFreshZip, trackGroupZipTarget } from "../utils/downloadCache";
import { getClient } from "../utils/getClient";
import { buildPostExportFiles } from "../utils/postExport";
import { catalogExportPostsKey } from "../utils/storage";

const PENDING_STATES = [
  "waiting",
  "prioritized",
  "delayed",
  "active",
  "waiting-children",
];

type Run = {
  catalogExportId: number;
  requestedAt: Date;
  format: string;
  profileId: number;
  asFaircampSite: boolean;
  linkPaymentsToInstance: boolean;
  includeProfile: boolean;
  includePosts: boolean;
};

const updateQueuedRow = (
  run: Run,
  trackGroupId: number,
  data: Prisma.CatalogExportReleaseUpdateManyMutationInput
) =>
  prisma.catalogExportRelease.updateMany({
    where: {
      catalogExportId: run.catalogExportId,
      trackGroupId,
      status: "QUEUED",
      runRequestedAt: run.requestedAt,
    },
    data,
  });

const currentVersions = async (trackGroupIds: number[]) =>
  new Map(
    (
      await prisma.trackGroup.findMany({
        where: { id: { in: trackGroupIds } },
        select: { id: true, downloadVersion: true },
      })
    ).map((trackGroup) => [trackGroup.id, trackGroup])
  );

const removeDeletedReleaseRows = (run: Run, trackGroupIds: number[]) =>
  prisma.catalogExportRelease.deleteMany({
    where: {
      catalogExportId: run.catalogExportId,
      trackGroupId: { in: trackGroupIds },
      runRequestedAt: run.requestedAt,
    },
  });

const settleQueuedRows = async (run: Run) => {
  const rows = await prisma.catalogExportRelease.findMany({
    where: {
      catalogExportId: run.catalogExportId,
      status: "QUEUED",
      runRequestedAt: run.requestedAt,
    },
    select: { trackGroupId: true },
  });
  const trackGroups = await currentVersions(
    rows.map((row) => row.trackGroupId)
  );
  const deleted = rows
    .map((row) => row.trackGroupId)
    .filter((trackGroupId) => !trackGroups.has(trackGroupId));
  if (deleted.length > 0) {
    await removeDeletedReleaseRows(run, deleted);
  }

  let waiting = 0;
  for (const trackGroup of trackGroups.values()) {
    const target = trackGroupZipTarget(trackGroup);
    const job = await generateAlbumQueue.getJob(zipJobId(target, run.format));
    const state = job ? await job.getState() : "unknown";

    if (PENDING_STATES.includes(state)) {
      waiting += 1;
      continue;
    }
    if (
      state === "failed" &&
      (job?.finishedOn ?? 0) >= run.requestedAt.getTime()
    ) {
      await updateQueuedRow(run, trackGroup.id, { status: "FAILED" });
      continue;
    }

    const fresh = await getFreshZip(target, run.format);
    if (fresh) {
      await updateQueuedRow(run, trackGroup.id, {
        status: "READY",
        version: target.version,
        missingTrackCount: fresh.missingTrackCount,
      });
    } else {
      await startGeneratingZip({ target, format: run.format, forExport: true });
      waiting += 1;
    }
  }
  return waiting;
};

const assembleRun = async (run: Run) => {
  const rows = await prisma.catalogExportRelease.findMany({
    where: {
      catalogExportId: run.catalogExportId,
      status: "READY",
      runRequestedAt: run.requestedAt,
    },
    select: { trackGroupId: true, version: true },
  });
  const trackGroups = await currentVersions(
    rows.map((row) => row.trackGroupId)
  );
  const deleted = rows
    .map((row) => row.trackGroupId)
    .filter((trackGroupId) => !trackGroups.has(trackGroupId));
  if (deleted.length > 0) {
    await removeDeletedReleaseRows(run, deleted);
  }

  const outdated = rows.filter((row) => {
    const trackGroup = trackGroups.get(row.trackGroupId);
    return trackGroup && trackGroup.downloadVersion !== row.version;
  });
  if (trackGroups.size === 0) {
    return { empty: true as const };
  }
  if (outdated.length > 0) {
    return { missing: outdated.map((row) => row.trackGroupId) };
  }

  const posts = run.includePosts
    ? await buildPostExportFiles(run.profileId)
    : { files: [], posts: undefined };
  const result = await assembleArchive({
    catalogExportId: run.catalogExportId,
    format: run.format,
    targets: [...trackGroups.values()].map(trackGroupZipTarget),
    buildExtraFiles: (archivedReleases) =>
      buildCatalogExportFiles({
        profileId: run.profileId,
        archivedReleases,
        asFaircampSite: run.asFaircampSite,
        linkPaymentsToInstance: run.linkPaymentsToInstance,
        includeProfile: run.includeProfile,
        posts: posts.posts,
      }),
    storeExtras: async () =>
      posts.files.length > 0
        ? [
            await storeEntriesAsZip(
              catalogExportPostsKey(run.catalogExportId),
              posts.files
            ),
          ]
        : [],
  });
  return "key" in result
    ? result
    : { missing: result.missing.map((target) => target.trackGroupId) };
};

const reopen = async (run: Run, trackGroupIds: number[]) => {
  await prisma.catalogExportRelease.updateMany({
    where: {
      catalogExportId: run.catalogExportId,
      trackGroupId: { in: trackGroupIds },
      runRequestedAt: run.requestedAt,
    },
    data: { status: "QUEUED", version: null },
  });
  await prisma.catalogExport.updateMany({
    where: {
      id: run.catalogExportId,
      requestedAt: run.requestedAt,
      state: "ASSEMBLING",
    },
    data: { state: "PREPARING" },
  });
};

const sendReadyEmail = async (catalogExportId: number, archiveSize: number) => {
  const catalogExport = await prisma.catalogExport.findUniqueOrThrow({
    where: { id: catalogExportId },
    include: { profile: true, requestedByUser: true },
  });
  if (!catalogExport.requestedByUser) {
    return;
  }
  const { applicationUrl } = await getClient();
  await sendMailQueue.add("send-mail", {
    template: "catalog-export-ready",
    message: { to: catalogExport.requestedByUser.email },
    locals: {
      artistName: catalogExport.profile.name,
      format: catalogExport.format.toUpperCase(),
      size: bytes(archiveSize, { unitSeparator: " " }),
      exportUrl: `${applicationUrl}/manage/artists/${catalogExport.profileId}/customize#catalog-export`,
      client: applicationUrl,
      host: process.env.API_DOMAIN,
    },
  });
};

export const onCoordinateCatalogExportFailed = async (
  job?: Job<CoordinateCatalogExportData>
) => {
  if (!job || (await job.getState()) !== "failed") {
    return;
  }
  await prisma.catalogExport.updateMany({
    where: {
      id: job.data.catalogExportId,
      requestedAt: new Date(job.data.requestedAt),
      state: { in: ["PREPARING", "ASSEMBLING"] },
    },
    data: { state: "FAILED" },
  });
};

export default async (job: Job<CoordinateCatalogExportData>) => {
  const { catalogExportId, tick } = job.data;
  const requestedAt = new Date(job.data.requestedAt);
  const catalogExport = await prisma.catalogExport.findFirst({
    where: {
      id: catalogExportId,
      requestedAt,
      state: { in: ["PREPARING", "ASSEMBLING"] },
    },
  });
  if (!catalogExport) {
    return { stale: true };
  }
  const run: Run = {
    catalogExportId,
    requestedAt,
    format: catalogExport.format,
    profileId: catalogExport.profileId,
    asFaircampSite: catalogExport.asFaircampSite,
    linkPaymentsToInstance: catalogExport.linkPaymentsToInstance,
    includeProfile: catalogExport.includeProfile,
    includePosts: catalogExport.includePosts,
  };

  if (catalogExport.state === "PREPARING") {
    const waiting = await settleQueuedRows(run);
    if (waiting > 0) {
      await addCoordinatorTick(catalogExportId, requestedAt, tick + 1);
      return { waiting };
    }
    const { count } = await prisma.catalogExport.updateMany({
      where: { id: catalogExportId, requestedAt, state: "PREPARING" },
      data: { state: "ASSEMBLING" },
    });
    if (count !== 1) {
      return { stale: true };
    }
  }

  const result = await assembleRun(run);
  if ("empty" in result) {
    await prisma.catalogExport.updateMany({
      where: { id: catalogExportId, requestedAt, state: "ASSEMBLING" },
      data: { state: "FAILED" },
    });
    return { empty: true };
  }
  if (!("key" in result)) {
    await reopen(run, result.missing);
    await addCoordinatorTick(catalogExportId, requestedAt, tick + 1);
    return { reopened: result.missing.length };
  }

  const { count } = await prisma.catalogExport.updateMany({
    where: { id: catalogExportId, requestedAt, state: "ASSEMBLING" },
    data: {
      state: "READY",
      archiveKey: result.key,
      archiveSize: BigInt(result.archiveSize),
      archiveExpiresAt: new Date(
        Date.now() + CATALOG_EXPORT_ARCHIVE_LIFETIME_MS
      ),
    },
  });
  if (count !== 1) {
    return { stale: true };
  }

  await sendReadyEmail(catalogExportId, result.archiveSize);
  return { archiveSize: result.archiveSize };
};
