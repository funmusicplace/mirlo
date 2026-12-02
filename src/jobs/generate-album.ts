import { randomUUID } from "crypto";
import { promises as fsPromises } from "fs";
import path from "path";
import { PassThrough, Readable } from "stream";

import prisma from "@mirlo/prisma";
import { Image } from "@mirlo/prisma/client";
import archiver from "archiver";
import { Job, UnrecoverableError } from "bullmq";
import filenamify from "filenamify";

import { generateAlbumQueue, ZipJobData } from "../queues/album-queue";
import { sendMailQueue } from "../queues/send-mail-queue";
import {
  chooseTrackOutput,
  isSupportedDownloadFormat,
} from "../utils/audioFormats";
import {
  downloadableTrackWhere,
  getFreshZip,
  zipMetadata,
} from "../utils/downloadCache";
import { getClient } from "../utils/getClient";
import {
  ArtistLink,
  joinArtistNames,
  releaseArtistText,
  resolveReleaseArtists,
  resolveTrackArtists,
  trackArtistText,
  trackGroupArtistsInclude,
} from "../utils/releaseArtists";
import {
  downloadOriginalAudio,
  getCoverBuffer,
  getDownloadableContentReadStream,
  originalAudioExists,
  uploadZip,
  ZipTarget,
} from "../utils/storage";
import { hasSubscriptionTiers } from "../utils/subscriptionTier";
import { convertAudioToFormat, probeAudio } from "../utils/tracks";

import { logger } from "./queue-worker";

const NOTIFY_AFTER_MS = 60 * 1000;
const RELEASE_FOLDER_MAX_LENGTH = 80;

const TEMP_LOCATION = process.env.TEMP_LOCATION;

const readJobData = (data: Partial<ZipJobData>) => {
  const { target, format } = data;
  if (
    !target ||
    !Number.isInteger(target.id) ||
    !Number.isInteger(target.trackGroupId) ||
    !Number.isInteger(target.version) ||
    !isSupportedDownloadFormat(format)
  ) {
    throw new UnrecoverableError(
      `generate-album: invalid job data ${JSON.stringify(data)}`
    );
  }
  return { target, format };
};

const releaseInclude = {
  trackGroupArtists: trackGroupArtistsInclude,
  profile: { include: { user: true } },
} as const;

const loadRelease = (target: ZipTarget) =>
  prisma.trackGroup.findFirst({
    where: { id: target.trackGroupId },
    include: {
      ...releaseInclude,
      tracks: {
        where: {
          ...downloadableTrackWhere,
          ...(target.type === "track" ? { id: target.id } : {}),
        },
        include: {
          audio: true,
          trackArtists: true,
          license: true,
          image: true,
        },
      },
      cover: true,
      _count: { select: { tracks: { where: { deletedAt: null } } } },
    },
  });

type Release = NonNullable<Awaited<ReturnType<typeof loadRelease>>>;
type ReleaseTrack = Release["tracks"][number];

const releaseFolderBase = (release: {
  title: string | null;
  trackGroupArtists: Release["trackGroupArtists"];
  profile: Release["profile"];
}) =>
  filenamify(
    `${releaseArtistText(release.trackGroupArtists, release.profile)} - ${release.title?.trim() || "Untitled"}`,
    { maxLength: RELEASE_FOLDER_MAX_LENGTH }
  ).replace(/[ .]+$/, "");

const releaseFolderName = async (release: Release) => {
  const base = releaseFolderBase(release);
  const others = await prisma.trackGroup.findMany({
    where: {
      profileId: release.profileId,
      id: { not: release.id },
      isHiddenTrackGroupForSongDrafts: false,
    },
    select: { title: true, ...releaseInclude },
  });
  const collides = others.some(
    (other) => releaseFolderBase(other).toLowerCase() === base.toLowerCase()
  );
  return collides ? `${base} (${release.urlSlug})` : base;
};

const writeCovers = async (cover: Image | null, folder: string) => {
  const written: string[] = [];
  if (!cover) {
    return written;
  }
  await fsPromises.mkdir(folder, { recursive: true });

  for (const ext of ["webp", "jpg"] as const) {
    try {
      const { buffer } = await getCoverBuffer(cover, ext);
      if (buffer) {
        const destination = `${folder}/cover.${ext}`;
        await fsPromises.writeFile(destination, buffer);
        written.push(destination);
      }
    } catch (e) {
      logger.error(
        `cover ${cover.id}: couldn't fetch the ${ext} version: ${e}`
      );
    }
  }

  return written;
};

const embeddableCover = (covers: string[]) =>
  covers.find((cover) => cover.endsWith(".jpg")) ?? covers[0];

const uniqueName = (names: Set<string>, base: string) => {
  let name = base;
  let suffix = 2;
  while (names.has(name)) {
    name = `${base} (${suffix})`;
    suffix += 1;
  }
  names.add(name);
  return name;
};

const trackFileBase = (
  track: ReleaseTrack,
  index: number,
  releaseArtists: ArtistLink[]
) => {
  const trackArtistName = trackArtistText(
    resolveTrackArtists(track.trackArtists, releaseArtists)
  );
  const namePrefix =
    trackArtistName && trackArtistName !== joinArtistNames(releaseArtists)
      ? `${filenamify(trackArtistName)} - `
      : "";
  return `${track.order ?? index}-${namePrefix}${filenamify(track.title ?? "")}`;
};

const createArchive = (folder: string | undefined) => {
  const archive = archiver("zip", { store: true, forceLocalTime: true });
  const waiters = new Map<
    string,
    { resolve: () => void; reject: (err: Error) => void }
  >();
  let failure: Error | undefined;
  const entryName = (name: string) => (folder ? `${folder}/${name}` : name);

  const rejectAll = (err: Error) => {
    failure = failure ?? err;
    waiters.forEach((waiter) => waiter.reject(err));
    waiters.clear();
  };

  archive.on("warning", (err) => {
    logger.warn(`generate-album: archive warning: ${err.message}`);
  });
  archive.on("error", rejectAll);
  archive.on("entry", (entry) => {
    const waiter = waiters.get(entry.name);
    if (waiter) {
      waiters.delete(entry.name);
      waiter.resolve();
    }
  });

  const waitForEntry = (name: string) =>
    new Promise<void>((resolve, reject) => {
      if (failure) {
        return reject(failure);
      }
      waiters.set(name, { resolve, reject });
    });

  return {
    archive,
    rejectAll,
    appendFile: async (filePath: string, name: string) => {
      const written = waitForEntry(entryName(name));
      archive.file(filePath, { name: entryName(name) });
      await written;
      await fsPromises.rm(filePath, { force: true });
    },
    appendStream: async (stream: Readable, name: string) => {
      const written = waitForEntry(entryName(name));
      archive.append(stream, { name: entryName(name) });
      await written;
    },
  };
};

const buildZip = async (
  job: Job,
  target: ZipTarget,
  format: ReturnType<typeof readJobData>["format"],
  release: Release
) => {
  const tempFolder = `${TEMP_LOCATION}zips/${job.id}-${randomUUID()}`;
  const workFolder = `${tempFolder}/work`;
  await fsPromises.mkdir(workFolder, { recursive: true });

  const { releaseArtists } = resolveReleaseArtists(
    release.trackGroupArtists,
    release.profile
  );
  const buildTracks = release.tracks.flatMap((track) =>
    track.audio
      ? [
          {
            ...track,
            audio: track.audio,
            extension: track.audio.fileExtension ?? "mp3",
          },
        ]
      : []
  );

  const missing: typeof buildTracks = [];
  for (const track of buildTracks) {
    if (!(await originalAudioExists(track.audio.id, track.extension))) {
      missing.push(track);
    }
  }
  if (buildTracks.length > 0 && missing.length === buildTracks.length) {
    throw new Error(
      `generate-album: no original audio found for any track of trackGroup ${release.id}`
    );
  }

  const folder =
    target.type === "trackGroup" ? await releaseFolderName(release) : undefined;
  const pass = new PassThrough();
  const { archive, rejectAll, appendFile, appendStream } =
    createArchive(folder);
  archive.pipe(pass);
  const uploadDone = uploadZip(
    target,
    format,
    pass,
    zipMetadata(missing.length)
  );
  uploadDone.catch(rejectAll);

  try {
    const covers = await writeCovers(
      target.type === "track"
        ? (release.tracks[0]?.image ?? release.cover)
        : release.cover,
      workFolder
    );
    const tagContext = {
      title: release.title,
      coverLocation: embeddableCover(covers),
      releaseDate: release.releaseDate,
      totalTracks:
        target.type === "track" ? release.tracks.length : release._count.tracks,
      catalogNumber: release.catalogNumber,
    };
    const names = new Set<string>();
    let previous: Promise<void> = Promise.resolve();

    for (const [index, track] of buildTracks.entries()) {
      if (missing.includes(track)) {
        continue;
      }
      const { extension } = track;
      const originalPath = `${workFolder}/${track.audio.id}-original.${extension}`;

      await downloadOriginalAudio(track.audio.id, extension, originalPath);
      const output = chooseTrackOutput(
        { ...(await probeAudio(originalPath)), fileExtension: extension },
        format
      );
      const trackArtFolder = `${tempFolder}/track-art/${track.id}`;
      const trackCovers =
        target.type === "trackGroup"
          ? await writeCovers(track.image, trackArtFolder)
          : [];
      const destination = await convertAudioToFormat(
        {
          track,
          releaseArtists,
          trackGroup: {
            ...tagContext,
            coverLocation:
              embeddableCover(trackCovers) ?? tagContext.coverLocation,
          },
        },
        originalPath,
        output,
        `${workFolder}/${trackFileBase(track, index + 1, releaseArtists)}`
      );
      await fsPromises.rm(originalPath, { force: true });
      await fsPromises.rm(trackArtFolder, { recursive: true, force: true });

      await previous;
      previous = appendFile(
        destination,
        uniqueName(names, path.basename(destination))
      );
      await job.updateProgress(
        10 + Math.round((80 * (index + 1)) / buildTracks.length)
      );
    }
    await previous;

    for (const cover of covers) {
      await appendFile(cover, uniqueName(names, path.basename(cover)));
    }

    if (target.type === "trackGroup") {
      const contents = await prisma.downloadableContent.findMany({
        where: { trackGroups: { some: { trackGroupId: release.id } } },
      });
      for (const content of contents) {
        const stream = await getDownloadableContentReadStream(content.id);
        if (!stream) {
          throw new Error(`downloadable content ${content.id} has no body`);
        }
        await appendStream(
          stream,
          uniqueName(names, filenamify(content.originalFilename ?? content.id))
        );
      }
    }

    await archive.finalize();
    await uploadDone;
  } catch (e) {
    const error = e instanceof Error ? e : new Error(String(e));
    pass.destroy(error);
    archive.abort();
    await uploadDone.catch(() => undefined);
    throw error;
  } finally {
    await fsPromises.rm(tempFolder, { recursive: true, force: true });
  }

  return { missing };
};

const reportMissingAudio = async (
  release: Release,
  missing: Awaited<ReturnType<typeof buildZip>>["missing"]
) => {
  const owner = release.profile.user;
  if (missing.length === 0 || !owner) {
    return;
  }
  const { applicationUrl } = await getClient();

  for (const track of missing) {
    const claimed = await prisma.trackAudio.updateMany({
      where: { id: track.audio.id, missingReportedAt: null },
      data: { missingReportedAt: new Date() },
    });
    if (claimed.count !== 1) {
      continue;
    }
    await sendMailQueue.add("send-mail", {
      template: "missing-track-audio",
      message: { to: owner.email },
      locals: {
        trackTitle: track.title,
        releaseTitle: release.title,
        editUrl: `${applicationUrl}/manage/artists/${release.profileId}/release/${release.id}`,
        client: applicationUrl,
        host: process.env.API_DOMAIN,
      },
    });
  }
};

const notifyRequesters = async (job: Job, release: Release, format: string) => {
  const latest = job.id ? await generateAlbumQueue.getJob(job.id) : undefined;
  const requestedByUserIds: number[] =
    latest?.data.requestedByUserIds ?? job.data.requestedByUserIds;

  if (requestedByUserIds.length === 0) {
    return;
  }

  const users = await prisma.user.findMany({
    where: { id: { in: requestedByUserIds } },
  });

  if (users.length === 0) {
    return;
  }

  const { applicationUrl } = await getClient();
  const artist = release.profile;
  const artistHasSubscriptionTiers = await hasSubscriptionTiers(artist.id);

  await Promise.all(
    users.map((user) =>
      sendMailQueue.add("send-mail", {
        template: "download-ready",
        message: { to: user.email },
        locals: {
          trackGroup: {
            title: release.title,
            urlSlug: release.urlSlug,
            artist: { name: artist.name, urlSlug: artist.urlSlug },
            trackGroupArtists: release.trackGroupArtists,
          },
          format,
          client: applicationUrl,
          host: process.env.API_DOMAIN,
          hasSubscriptionTiers: artistHasSubscriptionTiers,
        },
      })
    )
  );
};

export default async (job: Job) => {
  const { target, format } = readJobData(job.data);
  const startedAt = Date.now();

  const fresh = await getFreshZip(target, format);
  if (fresh) {
    return { missingTrackCount: fresh.missingTrackCount };
  }

  const release = await loadRelease(target);
  if (!release) {
    throw new UnrecoverableError(
      `generate-album: trackGroup ${target.trackGroupId} not found`
    );
  }
  if (release.downloadVersion !== target.version) {
    logger.info(
      `generate-album: trackGroup ${release.id} moved past version ${target.version}, nothing to build`
    );
    return { outdated: true };
  }

  const { missing } = await buildZip(job, target, format, release);
  await reportMissingAudio(release, missing);

  if (
    target.type === "trackGroup" &&
    Date.now() - startedAt > NOTIFY_AFTER_MS
  ) {
    try {
      await notifyRequesters(job, release, format);
    } catch (e) {
      logger.error(
        `Couldn't queue download-ready email for trackGroup ${release.id}`
      );
      console.error(e);
    }
  }

  return { missingTrackCount: missing.length };
};
