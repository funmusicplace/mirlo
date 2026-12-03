import { existsSync } from "fs";

import prisma from "@mirlo/prisma";
import {
  License,
  Track,
  TrackArtist,
  TrackArtistAppearance,
  TrackAudio,
} from "@mirlo/prisma/client";
import filenamify from "filenamify";
import ffmpeg from "fluent-ffmpeg";

import logger from "../logger";

import { AudioMuxer, SourceAudio, TrackOutput } from "./audioFormats";
import { clearImageSlot } from "./pendingImage";
import {
  ArtistLink,
  joinArtistNames,
  resolveTrackArtists,
  trackArtistText,
} from "./releaseArtists";
import { removeAudioFiles } from "./storage";

export const deleteTrack = async (trackId: number) => {
  await clearImageSlot("TRACK", trackId);
  const { trackGroupId } = await prisma.track.delete({
    where: {
      id: trackId,
    },
  });

  const remaining = await prisma.track.findMany({
    where: { trackGroupId, trackGroup: { deletedAt: null } },
    select: { id: true },
    take: 2,
  });
  if (remaining.length === 1) {
    await clearImageSlot("TRACK", remaining[0].id);
  }

  const audio = await prisma.trackAudio.findFirst({
    where: {
      trackId: trackId,
    },
  });
  if (audio) {
    await prisma.trackAudio.delete({
      where: {
        trackId: trackId,
      },
    });
    try {
      await removeAudioFiles(audio.id);
    } catch (e) {
      logger.error("no object found, that's all right though");
    }
  }

  await prisma.trackArtist.deleteMany({
    where: {
      trackId: trackId,
    },
  });
};

const generateDestination = (output: TrackOutput, destinationBase: string) =>
  `${destinationBase}${output.audioBitrate ? `.${output.audioBitrate}` : ""}.${output.extension}`;

const asStringValue = (value: unknown): string | undefined => {
  if (value === null || value === undefined) {
    return undefined;
  }
  if (Array.isArray(value)) {
    const joined = value
      .map((v) => (v === null || v === undefined ? "" : String(v).trim()))
      .filter(Boolean)
      .join(", ");
    return joined || undefined;
  }

  const normalized = String(value).trim();
  return normalized || undefined;
};

const addMetadataTag = (
  processor: ffmpeg.FfmpegCommand,
  key: string,
  value: unknown
) => {
  const normalizedValue = asStringValue(value);
  if (!normalizedValue) {
    return;
  }

  processor.outputOptions("-metadata", `${key}=${normalizedValue}`);
};

const replayGainDb = (value: unknown) => {
  const dB = (value as { dB?: unknown } | undefined)?.dB;
  return typeof dB === "number" ? `${dB.toFixed(2)} dB` : undefined;
};

const replayGainPeak = (value: unknown) => {
  const ratio = (value as { ratio?: unknown } | undefined)?.ratio;
  return typeof ratio === "number" ? ratio.toFixed(6) : undefined;
};

const addTrackMetadataTags = (
  processor: ffmpeg.FfmpegCommand,
  track: Track & { license?: License | null },
  trackGroupTitle: string | null,
  albumArtistName: string,
  muxer: AudioMuxer,
  trackGroupContext?: {
    releaseDate?: Date | null;
    totalTracks?: number | null;
    catalogNumber?: string | null;
  }
) => {
  const trackMetadata = (track.metadata ?? {}) as {
    common?: Record<string, unknown>;
  };
  const common = trackMetadata.common ?? {};
  const isId3 = muxer === "mp3";

  const lyricsValue =
    track.lyrics ?? common.lyrics ?? common.unsynchronisedLyrics;

  addMetadataTag(processor, "title", track.title);
  addMetadataTag(processor, "album", trackGroupTitle);
  addMetadataTag(processor, "album_artist", albumArtistName);

  // Many ID3 readers (Apple Music, foobar2000) expect "N/total" — without
  // the total they may treat the album as un-numbered and fall back to
  // alphabetical order. See #633.
  const trackOrderTag =
    track.order && trackGroupContext?.totalTracks
      ? `${track.order}/${trackGroupContext.totalTracks}`
      : track.order;
  addMetadataTag(processor, "track", trackOrderTag);

  const disk = common.disk as
    | { no?: number | null; of?: number | null }
    | undefined;
  addMetadataTag(
    processor,
    "disc",
    disk?.no && disk.of ? `${disk.no}/${disk.of}` : disk?.no
  );

  addMetadataTag(processor, "lyrics", lyricsValue);
  // Different ffmpeg/id3 readers expose lyrics via different frame mappings.
  addMetadataTag(processor, "unsynchronised_lyrics", lyricsValue);
  addMetadataTag(processor, "USLT", lyricsValue);

  // Preserve common ID3-like metadata fields that often come from uploaded files.
  addMetadataTag(processor, "genre", common.genre);

  // Fall back to the trackGroup's releaseDate for date/year when the source
  // file's metadata doesn't carry them. Most artists upload "raw" files
  // without these tags, which is why downloads have appeared dateless. See
  // #633.
  const releaseYear = trackGroupContext?.releaseDate
    ? new Date(trackGroupContext.releaseDate).getUTCFullYear()
    : undefined;
  const releaseDateString = trackGroupContext?.releaseDate
    ? new Date(trackGroupContext.releaseDate).toISOString().slice(0, 10)
    : undefined;
  addMetadataTag(
    processor,
    "date",
    common.date ?? common.year ?? releaseDateString ?? releaseYear
  );
  addMetadataTag(processor, "year", common.year ?? releaseYear);

  addMetadataTag(processor, "composer", common.composer);
  addMetadataTag(processor, "lyricist", common.lyricist);
  addMetadataTag(
    processor,
    "copyright",
    common.copyright ??
      (track.license?.link
        ? `${track.license.name} (${track.license.link})`
        : track.license?.name)
  );
  addMetadataTag(processor, "label", common.label);
  addMetadataTag(processor, "language", common.language);
  addMetadataTag(processor, "isrc", track.isrc);
  addMetadataTag(processor, "CATALOGNUMBER", trackGroupContext?.catalogNumber);
  addMetadataTag(processor, isId3 ? "TBPM" : "BPM", common.bpm);
  addMetadataTag(processor, isId3 ? "TKEY" : "KEY", common.key);

  if (muxer !== "opus") {
    addMetadataTag(
      processor,
      "REPLAYGAIN_TRACK_GAIN",
      replayGainDb(common.replaygain_track_gain)
    );
    addMetadataTag(
      processor,
      "REPLAYGAIN_TRACK_PEAK",
      replayGainPeak(common.replaygain_track_peak)
    );
    addMetadataTag(
      processor,
      "REPLAYGAIN_ALBUM_GAIN",
      replayGainDb(common.replaygain_album_gain)
    );
    addMetadataTag(
      processor,
      "REPLAYGAIN_ALBUM_PEAK",
      replayGainPeak(common.replaygain_album_peak)
    );
  }

  const comments = [
    asStringValue(common.comment),
    asStringValue(common.description),
  ]
    .filter(Boolean)
    .join("\n");
  addMetadataTag(processor, "comment", comments);

  // Round-trip MusicBrainz identifiers as TXXX frames so they survive the
  // `-map_metadata -1` wipe. ffmpeg can't emit a proper UFID frame via
  // -metadata, so the recording id is written under both names taggers use
  // for it (see #1864).
  addMetadataTag(
    processor,
    "MusicBrainz Recording Id",
    common.musicbrainz_recordingid
  );
  addMetadataTag(
    processor,
    "MusicBrainz Track Id",
    common.musicbrainz_recordingid
  );
  addMetadataTag(
    processor,
    "MusicBrainz Release Track Id",
    common.musicbrainz_trackid
  );
  addMetadataTag(processor, "MusicBrainz Album Id", common.musicbrainz_albumid);
  addMetadataTag(
    processor,
    "MusicBrainz Artist Id",
    common.musicbrainz_artistid
  );
  addMetadataTag(
    processor,
    "MusicBrainz Album Artist Id",
    common.musicbrainz_albumartistid
  );
  addMetadataTag(
    processor,
    "MusicBrainz Release Group Id",
    common.musicbrainz_releasegroupid
  );
  addMetadataTag(processor, "MusicBrainz Work Id", common.musicbrainz_workid);
  addMetadataTag(processor, "MusicBrainz Disc Id", common.musicbrainz_discid);
};

const addTrackArtistRoleTags = (
  processor: ffmpeg.FfmpegCommand,
  trackArtists: TrackArtist[],
  releaseArtists: ArtistLink[]
) => {
  const sortedArtists = [...(trackArtists ?? [])].sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0)
  );

  addMetadataTag(
    processor,
    "artist",
    trackArtistText(resolveTrackArtists(trackArtists, releaseArtists))
  );

  const roleEntries = sortedArtists
    .filter((artist) => artist.artistName)
    .map((artist) => {
      const role = artist.role?.trim();
      return role ? `${artist.artistName} (${role})` : artist.artistName;
    });

  addMetadataTag(processor, "performer", roleEntries.join(", "));

  const composers = sortedArtists
    .filter((artist) => {
      const role = artist.role?.toLowerCase() ?? "";
      return role.includes("composer") || role.includes("writer");
    })
    .map((artist) => artist.artistName)
    .filter(Boolean);
  if (composers.length > 0) {
    addMetadataTag(processor, "composer", composers.join(", "));
  }
};

const trackFileBase = (
  track: {
    order: number | null;
    title: string | null;
    trackArtists: Parameters<typeof resolveTrackArtists>[0];
  },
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

export const trackFileStems = (
  tracks: (Parameters<typeof trackFileBase>[0] & { id: number })[],
  releaseArtists: ArtistLink[]
) => {
  const taken = new Set<string>();
  const stems = new Map<number, string>();
  tracks.forEach((track, index) => {
    const base = trackFileBase(track, index + 1, releaseArtists);
    let stem = base;
    for (let suffix = 2; taken.has(stem.toLowerCase()); suffix += 1) {
      stem = `${base} (${suffix})`;
    }
    taken.add(stem.toLowerCase());
    stems.set(track.id, stem);
  });
  return stems;
};

const MUXERS_WITH_COVER: AudioMuxer[] = ["mp3", "ipod", "flac"];

export const convertAudioToFormat = (
  content: {
    track: Track & {
      audio?: TrackAudio | null;
      trackArtists: TrackArtist[];
      license?: License | null;
    };
    releaseArtists: ArtistLink[];
    trackGroup: {
      title: string | null;
      coverLocation?: string;
      releaseDate?: Date | null;
      totalTracks?: number | null;
      catalogNumber?: string | null;
    };
  },
  inputPath: string,
  output: TrackOutput,
  destinationBase: string
) =>
  new Promise<string>((resolve, reject) => {
    const audioId = content.track.audio?.id;
    const destination = generateDestination(output, destinationBase);
    logger.info(
      `audioId ${audioId}: ${output.audioCodec} into ${output.muxer} going to ${destination}`
    );

    const hasEmbeddedCoverArt =
      MUXERS_WITH_COVER.includes(output.muxer) &&
      !!content.trackGroup.coverLocation &&
      fileExists(content.trackGroup.coverLocation);

    const processor = createFfmpegCommand(inputPath)
      .toFormat(output.muxer)
      .outputOptions("-map_metadata", "-1")
      .outputOptions("-charset", "UTF-8")
      .outputOptions("-id3v2_version", "3")
      .on("error", (err: { message: unknown }) => {
        logger.error(
          `audioId ${audioId}: error writing ${output.muxer}: ${err.message}`
        );
        reject(err);
      })
      .on("end", () => {
        logger.info(`audioId ${audioId}: done writing ${destination}`);
        resolve(destination);
      });

    if (!hasEmbeddedCoverArt) {
      processor.noVideo();
    }

    addTrackMetadataTags(
      processor,
      content.track,
      content.trackGroup.title,
      joinArtistNames(content.releaseArtists),
      output.muxer,
      {
        releaseDate: content.trackGroup.releaseDate,
        totalTracks: content.trackGroup.totalTracks,
        catalogNumber: content.trackGroup.catalogNumber,
      }
    );
    addTrackArtistRoleTags(
      processor,
      content.track.trackArtists,
      content.releaseArtists
    );

    if (hasEmbeddedCoverArt && content.trackGroup.coverLocation) {
      processor
        .input(content.trackGroup.coverLocation)
        .outputOptions("-map", "0:a:0")
        .outputOptions("-map", "1:v:0")
        .outputOptions("-c:v", "mjpeg")
        .outputOptions("-disposition:v:0", "attached_pic")
        .outputOptions("-metadata:s:v", "title=Cover (front)")
        .outputOptions("-metadata:s:v", "comment=Cover (front)");
    }
    processor.audioCodec(output.audioCodec);
    if (output.audioBitrate) {
      processor.audioBitrate(output.audioBitrate);
    }

    processor.save(destination);
  });

export const probeAudio = (
  inputPath: string
): Promise<Omit<SourceAudio, "fileExtension">> =>
  new Promise((resolve, reject) => {
    ffmpeg.ffprobe(inputPath, (err, data) => {
      if (err) {
        return reject(err);
      }
      const stream = data.streams.find((s) => s.codec_type === "audio");
      if (!stream?.codec_name) {
        return reject(new Error(`No audio stream found in ${inputPath}`));
      }
      const rawBits = Number(stream.bits_per_raw_sample);
      const bitsPerSample =
        (Number.isFinite(rawBits) && rawBits > 0 ? rawBits : undefined) ??
        (stream.bits_per_sample || undefined);
      resolve({
        codec: stream.codec_name,
        bitsPerSample: bitsPerSample ?? null,
      });
    });
  });

export const createFfmpegCommand = (inputPath: string) => ffmpeg(inputPath);

export const fileExists = (filePath: string) => existsSync(filePath);

type TrackArtistInput = {
  artistName: string;
  artistId: number;
  role: string;
  appearsAs?: TrackArtistAppearance;
  isCoAuthor?: boolean;
  order: number;
};

type StoredAppearance = {
  appearsAs: TrackArtistAppearance;
  isCoAuthor: boolean;
};

const appearanceFromInput = (
  ta: TrackArtistInput,
  stored?: StoredAppearance
) => {
  const sentAppearance = Object.values(TrackArtistAppearance).includes(
    ta.appearsAs as TrackArtistAppearance
  )
    ? ta.appearsAs
    : undefined;
  if (sentAppearance && sentAppearance !== stored?.appearsAs) {
    return sentAppearance;
  }
  if (
    typeof ta.isCoAuthor !== "boolean" ||
    ta.isCoAuthor === stored?.isCoAuthor
  ) {
    return undefined;
  }
  if (!ta.isCoAuthor) {
    return TrackArtistAppearance.CREDITS_ONLY;
  }
  return stored && stored.appearsAs !== TrackArtistAppearance.CREDITS_ONLY
    ? stored.appearsAs
    : TrackArtistAppearance.FEATURED;
};

export const trackArtistFields = (
  ta: TrackArtistInput,
  { stored }: { stored?: StoredAppearance } = {}
) => {
  const appearsAs = appearanceFromInput(ta, stored);
  return {
    artistId: ta.artistId,
    artistName: ta.artistName,
    role: ta.role,
    appearsAs,
    ...(appearsAs
      ? { isCoAuthor: appearsAs !== TrackArtistAppearance.CREDITS_ONLY }
      : {}),
    order: ta.order,
  };
};

export const updateTrackArtists = async (
  trackId: number,
  trackArtists?: (TrackArtistInput & { id: string })[]
) => {
  if (!trackArtists) {
    return;
  }
  const currentTrackArtists = await prisma.trackArtist.findMany({
    where: {
      trackId: Number(trackId),
    },
  });

  let trackArtistIds = trackArtists.map((ta) => ta.id);

  const newTrackArtists = trackArtists.filter((ta) => !ta.id);
  const existingTrackArtists = trackArtists.filter((ta) => ta.id);
  const oldTrackArtists = currentTrackArtists.filter(
    (ta) => !trackArtistIds.includes(ta.id)
  );

  await prisma.trackArtist.createMany({
    data: newTrackArtists.map((nta) => ({
      trackId: Number(trackId),
      ...trackArtistFields(nta),
    })),
  });

  await Promise.all(
    existingTrackArtists.map((eta) =>
      prisma.trackArtist.updateMany({
        where: {
          id: eta.id,
          trackId: Number(trackId),
        },
        data: trackArtistFields(eta, {
          stored: currentTrackArtists.find((cta) => cta.id === eta.id),
        }),
      })
    )
  );

  await prisma.trackArtist.deleteMany({
    where: {
      id: {
        in: oldTrackArtists.map((ota) => ota.id),
      },
    },
  });

  return prisma.trackArtist.findMany({
    where: {
      trackId: trackId,
    },
  });
};
