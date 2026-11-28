import { createReadStream, promises as fsPromises } from "fs";
import { PassThrough } from "stream";

import prisma from "@mirlo/prisma";
import {
  Profile,
  Track,
  TrackArtist,
  TrackAudio,
  TrackGroup,
  Image,
} from "@mirlo/prisma/client";
import archiver from "archiver";
import { Job } from "bullmq";
import filenamify from "filenamify";
import { compact, keyBy } from "lodash";

import { sendMailQueue } from "../queues/send-mail-queue";
import { getClient } from "../utils/getClient";
import {
  ArtistLink,
  joinArtistNames,
  resolveReleaseArtists,
  resolveTrackArtists,
  trackArtistText,
  trackGroupArtistsInclude,
} from "../utils/releaseArtists";
import {
  downloadOriginalAudio,
  getDownloadableContentBuffer,
  getCoverBuffer,
  uploadZip,
  zipExists,
} from "../utils/storage";
import { hasSubscriptionTiers } from "../utils/subscriptionTier";
import { convertAudioToFormat } from "../utils/tracks";

import { logger } from "./queue-worker";

const NOTIFY_AFTER_MS = 60 * 1000;

export type Format = {
  format: "mp3" | "wav" | "flac" | "opus" | "libmp3lame" | "ipod";
  audioCodec?: "flac" | "libmp3lame" | "opus" | "wav" | "alac";
  audioBitrate?: "320" | "256" | "128";
  fileExtension?: string;
};

const TEMP_LOCATION = process.env.TEMP_LOCATION;

const parseFormat = (format: string): Format => {
  const split = format.split(".");
  const form = split[split.length - 1] as
    | "wav"
    | "mp3"
    | "flac"
    | "opus"
    | "alac";

  if (form === "alac") {
    return {
      format: "ipod",
      audioCodec: "alac",
      fileExtension: "m4a",
    };
  }

  const codec =
    form === "mp3"
      ? "libmp3lame"
      : form === "wav"
        ? undefined
        : (form as "flac" | "libmp3lame" | "opus");
  const bitrate =
    form === "mp3" || form === "opus"
      ? (split[0] as "320" | "256" | "128")
      : undefined;

  return {
    format: form,
    audioCodec: codec,
    audioBitrate: bitrate,
  };
};

const downloadTracks = async ({
  tracks,
  progress,
  job,
  tempFolder,
  format,
  trackGroup,
  trackCoverLocations = {},
  releaseArtists,
}: {
  tracks: (Track & { audio?: TrackAudio; trackArtists: TrackArtist[] })[];
  trackGroup: {
    title: string | null;
    coverLocation?: string;
    releaseDate?: Date | null;
    totalTracks?: number | null;
    catalogNumber?: string | null;
  };
  trackCoverLocations?: Record<number, string | undefined>;
  progress: number;
  job: Job;
  tempFolder: string;
  format: Format;
  releaseArtists: ArtistLink[];
}) => {
  let i = 0;

  const licenses = keyBy(
    await prisma.license.findMany({
      where: { id: { in: compact(tracks.map((track) => track.licenseId)) } },
    }),
    "id"
  );

  for await (const track of tracks) {
    if (track.deletedAt) {
      logger.info(`trackId ${track.id}: Track is deleted, skipping conversion`);
      continue;
    }
    logger.info(`trackId ${track.id}: Processing track ${track.title}`);
    if (!track.audio) {
      logger.error(
        `trackId ${track.id}: No audio data found for track, skipping conversion`
      );
      continue;
    }
    const tempTrackPath = `${tempFolder}/${track.audio.id}-original.${track.audio.fileExtension}`;
    logger.info(`audioId ${track.audio.id}: Downloading to ${tempTrackPath}`);
    try {
      await downloadOriginalAudio(
        track.audio.id,
        track.audio.fileExtension ?? "mp3",
        tempTrackPath
      );
    } catch (e) {
      logger.error(
        `Error fetching original track: ${e}: ${track.audio.id}/original.${track.audio.fileExtension}`
      );
      await fsPromises.rm(tempTrackPath, { force: true });

      continue;
    }
    progress += (i * 70) / tracks.length;
    i += 1;
    await job.updateProgress(progress);
    logger.info(
      `audioId ${track.audio.id}: going to convert audio to format ${format.format}${format.audioBitrate ? `@${format.audioBitrate}` : ""}`
    );

    await new Promise((resolve, reject) => {
      const trackArtistName = trackArtistText(
        resolveTrackArtists(track.trackArtists, releaseArtists)
      );
      const namePrefix =
        trackArtistName && trackArtistName !== joinArtistNames(releaseArtists)
          ? `${filenamify(trackArtistName)} - `
          : "";
      const trackFileName = `${tempFolder}/${track.order ?? i}-${namePrefix}${filenamify(track.title ?? "")}`;

      if (track.audio) {
        logger.info(
          `audioId ${track.audio.id}: Processing stream for ${format.format}${
            format.audioBitrate
              ? `@${format.audioBitrate} to ${trackFileName}`
              : ""
          }`
        );

        convertAudioToFormat(
          {
            track: {
              ...track,
              license: track.licenseId ? licenses[track.licenseId] : null,
            },
            releaseArtists,
            trackGroup: {
              ...trackGroup,
              coverLocation:
                trackCoverLocations[track.id] ?? trackGroup.coverLocation,
            },
          },
          createReadStream(tempTrackPath),
          format,
          trackFileName,
          reject,
          resolve
        );
      } else {
        reject("No audio found for track, cannot convert");
      }
    });
    logger.info("Cleaning up audio files", tempTrackPath);
    await fsPromises.rm(tempTrackPath, { force: true });
  }
};

const zipFilesInFolder = async ({
  tempFolder,
  type,
  id,
  format,
}: {
  tempFolder: string;
  type: "track" | "trackGroup";
  id: number;
  format: string;
}) => {
  const profiler = logger.startTimer();

  await new Promise<void>(async (resolve, reject) => {
    const finalFilesInFolder = await fsPromises.readdir(tempFolder);

    logger.info(
      `zipFilesInFolder: ${tempFolder}: Zipping ${id}/${format}.zip: ${finalFilesInFolder.join(", ")}`
    );

    const archive = archiver("zip", {
      zlib: { level: 9 }, // Sets the compression level.
      forceLocalTime: true, // Workaround for UTF-8 support for filenames
    });

    // good practice to catch warnings (ie stat failures and other non-blocking errors)
    archive.on("warning", function (err) {
      if (err.code === "ENOENT") {
        // log warning
      } else {
        // throw error
        throw err;
      }
    });

    archive.on("error", function (err) {
      console.error("erroring", err);
      reject(err);
    });

    for (const file of finalFilesInFolder) {
      const uploadStream = createReadStream(`${tempFolder}/${file}`);
      const trackTitle = file;

      archive.append(uploadStream, { name: trackTitle });

      logger.info(`zipFilesInFolder: ${tempFolder}: Appending file ${file}`);
    }

    profiler.done({ message: "Done appending files" });

    const pass = new PassThrough();

    archive.pipe(pass);
    archive.finalize();
    try {
      await uploadZip(type, id, format, pass);

      logger.info(
        `zipFilesInFolder: ${tempFolder}: Cleaned up incoming bucket`
      );
      await fsPromises.rm(tempFolder, { recursive: true, force: true });
      logger.info(`Cleaned up ${tempFolder}`);
      resolve();
    } catch (e) {
      reject(e);
    }
  });
};

const downloadTrackGroupContent = async ({
  trackGroupId,
  contentDestination,
}: {
  trackGroupId: number;
  contentDestination: string;
}) => {
  logger.info(`downloadTrackGroupContent: ${trackGroupId}: Adding content`);

  try {
    const content = await prisma.downloadableContent.findMany({
      where: {
        trackGroups: {
          some: {
            trackGroupId,
          },
        },
      },
    });

    if (content.length === 0) {
      logger.info(
        `downloadTrackGroupContent: ${trackGroupId}: No downloadable content found`
      );
      return;
    }
    // Do this sequentially to be nicer on our in-app memory.
    for (const item of content) {
      logger.info(
        `downloadTrackGroupContent: ${trackGroupId}: Fetching content ${item.id}`
      );
      const { buffer } = await getDownloadableContentBuffer(item.id);

      if (buffer) {
        logger.info(
          `downloadTrackGroupContent: ${trackGroupId} writing content to disk`
        );
        const tempPath = `${contentDestination}/${filenamify(item.originalFilename ?? item.id)}`;
        await fsPromises.writeFile(tempPath, buffer);
      }
    }
  } catch (e) {
    logger.error(
      `downloadTrackGroupContent: ${trackGroupId}: Error fetching content: ${e}`
    );
  }
};

const downloadCover = async ({
  cover,
  coverDestination,
}: {
  cover?: Image | null;
  coverDestination: string;
}) => {
  let chosenCoverLocation: string | undefined;

  if (cover) {
    const coverId = cover.id;
    logger.info(`downloadCover: ${coverId}: Adding cover`);

    try {
      const { buffer } = await getCoverBuffer(cover, "webp");
      if (buffer) {
        await fsPromises.writeFile(coverDestination, buffer);
        chosenCoverLocation = coverDestination;
      }
    } catch (e) {
      logger.error(
        `downloadCover: ${coverId}: Error fetching cover in webp: ${e}`
      );
    }

    try {
      const { buffer: buffer2 } = await getCoverBuffer(cover, "jpg");
      if (buffer2) {
        const jpgDestination = coverDestination.replace(".webp", ".jpg");
        await fsPromises.writeFile(jpgDestination, buffer2);
        // Prefer jpg for ffmpeg attached_pic compatibility.
        chosenCoverLocation = jpgDestination;
      }
    } catch (e) {
      logger.error(
        `downloadCover: ${coverId}: Error fetching cover in jpg: ${e}`
      );
    }
  }

  return chosenCoverLocation;
};

const downloadAndZipTracks = async ({
  formatString,
  tempFolder,
  tracks,
  trackGroup,
  job,
  releaseArtists,
  destinationType,
}: {
  formatString: string;
  tempFolder: string;
  tracks: (Track & {
    audio: TrackAudio;
    trackArtists: TrackArtist[];
    image?: Image | null;
  })[];
  trackGroup: {
    title: string | null;
    id: number;
    cover?: Image | null;
    releaseDate?: Date | null;
    catalogNumber?: string | null;
  };
  job: Job;
  releaseArtists: ArtistLink[];
  destinationType: "track" | "trackGroup";
}) => {
  try {
    const format = parseFormat(formatString);
    logger.info(`downloadAndZipTracks: processing files for ${tempFolder}`);

    let progress = 10;
    const coverDestination = `${tempFolder}/cover.webp`;

    logger.info(`Checking if folder exists, if not creating it ${tempFolder}`);
    try {
      await fsPromises.stat(tempFolder);
    } catch (e) {
      await fsPromises.mkdir(tempFolder, { recursive: true });
    }
    logger.info(`Have folder locally ${tempFolder}`);

    const coverLocation = await downloadCover({
      cover:
        destinationType === "track"
          ? (tracks[0].image ?? trackGroup.cover)
          : trackGroup.cover,
      coverDestination,
    });

    const trackArtFolder = `${tempFolder}-track-art`;
    const trackCoverLocations: Record<number, string | undefined> = {};
    if (destinationType !== "track") {
      for (const track of tracks) {
        if (track.image) {
          await fsPromises.mkdir(trackArtFolder, { recursive: true });
          trackCoverLocations[track.id] = await downloadCover({
            cover: track.image,
            coverDestination: `${trackArtFolder}/${track.id}.webp`,
          });
        }
      }
    }

    try {
      await downloadTracks({
        tracks: tracks,
        progress,
        job,
        tempFolder,
        format,
        trackGroup: {
          title: trackGroup.title,
          coverLocation,
          releaseDate: trackGroup.releaseDate,
          totalTracks: tracks.filter((t) => !t.deletedAt).length,
          catalogNumber: trackGroup.catalogNumber,
        },
        trackCoverLocations,
        releaseArtists,
      });
    } finally {
      await fsPromises.rm(trackArtFolder, { recursive: true, force: true });
    }

    logger.info(`Downloaded tracks ${tempFolder}`);

    if (destinationType !== "track") {
      await downloadTrackGroupContent({
        trackGroupId: trackGroup.id,
        contentDestination: tempFolder,
      });
    }

    logger.info(`trackGroupId ${trackGroup.id}: Building zip`);

    const zipId = destinationType === "track" ? tracks[0].id : trackGroup.id;
    await zipFilesInFolder({
      tempFolder,
      type: destinationType,
      id: zipId,
      format: formatString,
    });

    await job.updateProgress(90);
  } catch (e) {
    logger.error(`Error building zip`);
    console.error(e);
  }
};

const notifyRequesters = async ({
  requestedByUserIds,
  trackGroup,
  artist,
  releaseArtistRows,
  formatString,
}: {
  requestedByUserIds: number[];
  trackGroup: TrackGroup;
  artist: Profile;
  releaseArtistRows: { artistName: string; order: number }[];
  formatString: string;
}) => {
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
  const artistHasSubscriptionTiers = await hasSubscriptionTiers(artist.id);

  await Promise.all(
    users.map((user) =>
      sendMailQueue.add("send-mail", {
        template: "download-ready",
        message: {
          to: user.email,
        },
        locals: {
          trackGroup: {
            title: trackGroup.title,
            urlSlug: trackGroup.urlSlug,
            artist: {
              name: artist.name,
              urlSlug: artist.urlSlug,
            },
            trackGroupArtists: releaseArtistRows,
          },
          format: formatString,
          client: applicationUrl,
          host: process.env.API_DOMAIN,
          hasSubscriptionTiers: artistHasSubscriptionTiers,
        },
      })
    )
  );
};

export default async (job: Job) => {
  const {
    trackGroup,
    format: formatString,
    tracks: queuedTracks,
    destinationType = "trackGroup",
    requestedByUserIds = [],
  } = job.data as {
    tracks: (Track & {
      audio: TrackAudio;
      trackArtists?: TrackArtist[];
      image?: Image | null;
    })[];
    trackGroup: TrackGroup & {
      cover: Image;
    };
    format: string;
    destinationType: "track" | "trackGroup";
    requestedByUserIds?: number[];
  };
  const tracks = queuedTracks.map((track) => ({
    ...track,
    trackArtists: track.trackArtists ?? [],
  }));
  const startedAt = Date.now();
  let tempFolder = `${TEMP_LOCATION}trackGroup/${trackGroup.id}/${formatString}`;

  if (destinationType === "track") {
    tempFolder = `${TEMP_LOCATION}track/${tracks[0].id}/${formatString}`;
  }

  try {
    const artist = await prisma.profile.findFirst({
      where: { id: trackGroup.profileId },
    });

    if (!artist) {
      throw "Couldn't find artist, weird";
    }

    const releaseArtistRows = await prisma.trackGroupArtist.findMany({
      where: { trackGroupId: trackGroup.id },
      orderBy: trackGroupArtistsInclude.orderBy,
    });
    const { releaseArtists } = resolveReleaseArtists(releaseArtistRows, artist);

    await downloadAndZipTracks({
      formatString,
      tempFolder,
      tracks,
      trackGroup,
      job,
      releaseArtists,
      destinationType,
    });

    const zipId = destinationType === "track" ? tracks[0].id : trackGroup.id;
    const builtZip = await zipExists(destinationType, zipId, formatString);

    if (
      builtZip &&
      destinationType === "trackGroup" &&
      Date.now() - startedAt > NOTIFY_AFTER_MS
    ) {
      try {
        await notifyRequesters({
          requestedByUserIds,
          trackGroup,
          artist,
          releaseArtistRows,
          formatString,
        });
      } catch (e) {
        logger.error(
          `Couldn't queue download-ready email for trackGroup ${trackGroup.id}`
        );
        console.error(e);
      }
    }
  } catch (e) {
    logger.error(`Error creating zip of tracks folder: ${tempFolder}`);
    if (e instanceof Error) {
      logger.error(`${e.message}: ${e.stack?.toString()}`);
    }
    await fsPromises.rm(tempFolder, { recursive: true, force: true });

    return { error: e };
  }
};
