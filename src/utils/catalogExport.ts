import prisma from "@mirlo/prisma";
import { CatalogExportReleaseStatus } from "@mirlo/prisma/client";

import { addCoordinatorTick } from "../queues/catalog-export-queue";

import { LosslessDownloadFormat } from "./audioFormats";
import { downloadableTrackWhere } from "./downloadCache";
import { AppError } from "./error";

export const CATALOG_EXPORT_ARCHIVE_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

export const prepareCatalogExport = async ({
  profileId,
  format,
  userId,
  asFaircampSite,
  linkPaymentsToInstance,
  includeProfile = true,
  includePosts = true,
}: {
  profileId: number;
  format: LosslessDownloadFormat;
  userId: number;
  asFaircampSite: boolean;
  linkPaymentsToInstance: boolean;
  includeProfile?: boolean;
  includePosts?: boolean;
}) => {
  const requestedAt = new Date();

  const catalogExport = await prisma.$transaction(async (tx) => {
    const releases = await tx.trackGroup.findMany({
      where: { profileId, isHiddenTrackGroupForSongDrafts: false },
      select: {
        id: true,
        _count: { select: { tracks: { where: downloadableTrackWhere } } },
      },
    });
    if (releases.every((release) => release._count.tracks === 0)) {
      throw new AppError({
        httpCode: 400,
        description: "This profile has no releases with audio to export yet.",
      });
    }

    const request = {
      requestedByUserId: userId,
      requestedAt,
      asFaircampSite,
      linkPaymentsToInstance,
      includeProfile,
      includePosts,
    };
    const upserted = await tx.catalogExport.upsert({
      where: { profileId_format: { profileId, format } },
      create: { profileId, format, ...request },
      update: { ...request, state: "PREPARING" },
    });

    await tx.catalogExportRelease.deleteMany({
      where: {
        catalogExportId: upserted.id,
        trackGroupId: { notIn: releases.map((release) => release.id) },
      },
    });

    const statusOf = (release: (typeof releases)[number]) =>
      (release._count.tracks > 0
        ? "QUEUED"
        : "NO_AUDIO") as CatalogExportReleaseStatus;
    const fresh = {
      runRequestedAt: requestedAt,
      version: null,
      missingTrackCount: 0,
    };

    await tx.catalogExportRelease.createMany({
      data: releases.map((release) => ({
        catalogExportId: upserted.id,
        trackGroupId: release.id,
        status: statusOf(release),
        ...fresh,
      })),
      skipDuplicates: true,
    });

    for (const status of ["QUEUED", "NO_AUDIO"] as const) {
      await tx.catalogExportRelease.updateMany({
        where: {
          catalogExportId: upserted.id,
          trackGroupId: {
            in: releases
              .filter((release) => statusOf(release) === status)
              .map((release) => release.id),
          },
        },
        data: { status, ...fresh },
      });
    }

    return upserted;
  });

  await addCoordinatorTick(catalogExport.id, requestedAt, 0);
};

export const getCatalogExport = async (
  profileId: number,
  format: LosslessDownloadFormat
) => {
  const catalogExport = await prisma.catalogExport.findUnique({
    where: { profileId_format: { profileId, format } },
    select: {
      state: true,
      format: true,
      asFaircampSite: true,
      linkPaymentsToInstance: true,
      includeProfile: true,
      includePosts: true,
      archiveSize: true,
      archiveExpiresAt: true,
      releases: {
        where: { trackGroup: { deletedAt: null } },
        select: {
          status: true,
          version: true,
          missingTrackCount: true,
          trackGroup: {
            select: { id: true, title: true, downloadVersion: true },
          },
        },
        orderBy: [
          { trackGroup: { releaseDate: "desc" } },
          { trackGroupId: "desc" },
        ],
      },
    },
  });

  if (!catalogExport) {
    return null;
  }

  const archiveAvailable =
    !!catalogExport.archiveExpiresAt &&
    catalogExport.archiveExpiresAt > new Date();

  return {
    state: catalogExport.state,
    format: catalogExport.format,
    asFaircampSite: catalogExport.asFaircampSite,
    linkPaymentsToInstance: catalogExport.linkPaymentsToInstance,
    includeProfile: catalogExport.includeProfile,
    includePosts: catalogExport.includePosts,
    archiveSize: archiveAvailable ? Number(catalogExport.archiveSize) : null,
    archiveExpiresAt: archiveAvailable ? catalogExport.archiveExpiresAt : null,
    releases: catalogExport.releases.map((release) => ({
      trackGroupId: release.trackGroup.id,
      title: release.trackGroup.title,
      status:
        release.status === "READY" &&
        release.version !== release.trackGroup.downloadVersion
          ? ("OUTDATED" as const)
          : release.status,
      missingTrackCount: release.missingTrackCount,
    })),
  };
};

export const getCatalogExportArchive = (
  profileId: number,
  format: LosslessDownloadFormat
) =>
  prisma.catalogExport.findFirst({
    where: {
      profileId,
      format,
      archiveKey: { not: null },
      archiveExpiresAt: { gt: new Date() },
    },
    select: {
      archiveKey: true,
      archiveSize: true,
      archiveExpiresAt: true,
      profile: { select: { name: true } },
    },
  });
