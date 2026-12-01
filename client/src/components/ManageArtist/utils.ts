import produce from "immer";
import { isPlainObject, mapValues, sortBy } from "lodash";
import type {
  IAudioMetadata,
  ICommonTagsResult,
  IPicture,
  ITag,
} from "music-metadata";
import { normalizeArtistName } from "utils/artist";

import { ACCEPTED_AUDIO } from "./ManageTrackGroup/AlbumFormComponents/ReplaceTrackAudioInput";
import { DOWNLOADABLE_CONTENT_MIME_TYPES } from "./Merch/DownloadableContent";

const produceNewStatusImpl = produce(
  (
    queue: { title: string; status: number }[],
    title: string,
    status: number
  ) => {
    const idx = queue.findIndex((i) => i.title === title);
    if (status === 100) {
      queue.splice(idx, 1);
      return queue;
    }
    if (queue?.[idx]) {
      queue[idx] = {
        ...queue[idx],
        status: status,
      };
    }
    return queue;
  }
);

export const produceNewStatus = <T extends { title: string; status: number }>(
  queue: T[],
  title: string,
  status: number
): T[] =>
  produceNewStatusImpl(
    queue as { title: string; status: number }[],
    title,
    status
  ) as T[];

export const fileListIntoArray = (fileList: FileList) => {
  if (fileList?.length > 0) {
    const files = [];

    for (let i = 0; i < fileList.length; i++) {
      const file = fileList.item(i);
      if (file) {
        files.push(file);
      }
    }
    return files;
  }

  return [];
};

export interface TrackData {
  trackId?: number;
  uploadPercent?: number;
  hide?: boolean;
  duration?: number;
  file: File;
  title: string;
  status: Track["status"];
  order: string;
  lyrics?: string[];
  isrc?: string;
  metadata: { [key: string]: any };
  trackArtists: {
    artistName?: string;
    artistId?: number;
    role?: string;
    appearsAs: TrackArtistAppearance;
    id?: string;
    trackId?: number;
    order: number;
  }[];
}

type ParsedItem = {
  file: File;
  metadata: NormalizedAudioMetadata;
};

type MetadataLyrics = NonNullable<IAudioMetadata["common"]["lyrics"]>;
type MetadataComments = NonNullable<IAudioMetadata["common"]["comment"]>;

type NormalizedAudioMetadata = Omit<IAudioMetadata, "common"> & {
  common: Omit<ICommonTagsResult, "lyrics" | "comment"> & {
    lyrics?: string[];
    comment?: string[];
  };
};

const lyricsToText = (
  lyrics?: MetadataLyrics | string[]
): string[] | undefined => {
  if (!lyrics?.length) {
    return undefined;
  }

  const text = lyrics.flatMap((lyric) => {
    if (typeof lyric === "string") {
      return lyric ? [lyric] : [];
    }
    if (lyric.text) {
      return [lyric.text];
    }
    return (lyric.syncText ?? [])
      .map((line) => line.text)
      .filter((line): line is string => Boolean(line));
  });

  return text.length > 0 ? text : undefined;
};

const commentsToText = (
  comments?: MetadataComments | string[]
): string[] | undefined => {
  if (!comments?.length) {
    return undefined;
  }

  const text = comments.flatMap((comment) => {
    if (typeof comment === "string") {
      return comment ? [comment] : [];
    }
    return comment.text ? [comment.text] : [];
  });

  return text.length > 0 ? text : undefined;
};

const utf8Decoder = new TextDecoder("utf-8", { fatal: true });

const latin1ToUtf8 = (value: string) => {
  if (!/[\u0080-ÿ]/.test(value) || /[^\u0000-ÿ]/.test(value)) {
    return value;
  }
  try {
    return utf8Decoder.decode(
      Uint8Array.from(value, (char) => char.charCodeAt(0))
    );
  } catch {
    return value;
  }
};

const fixWaveValue = (value: unknown): unknown => {
  if (typeof value === "string") {
    return latin1ToUtf8(value);
  }
  if (Array.isArray(value)) {
    return value.map(fixWaveValue);
  }
  if (isPlainObject(value) && typeof (value as ITag).id === "string") {
    return { ...(value as ITag), value: fixWaveValue((value as ITag).value) };
  }
  if (
    isPlainObject(value) &&
    typeof (value as MetadataComments[number]).text === "string"
  ) {
    return {
      ...(value as MetadataComments[number]),
      text: latin1ToUtf8((value as MetadataComments[number]).text as string),
    };
  }
  return value;
};

const fixWaveEncoding = (metadata: IAudioMetadata): IAudioMetadata => ({
  ...metadata,
  common: mapValues(metadata.common, fixWaveValue) as ICommonTagsResult,
  native: mapValues(metadata.native, (tags) =>
    tags.map((tag) => fixWaveValue(tag) as ITag)
  ),
});

/**
 * music-metadata 12 represents comments and lyrics as structured values.
 * Mirlo stores the common tag object and uses its plain text values for
 * display and for FFmpeg tag writing, so keep the previous string-array shape.
 */
export const normalizeMetadata = (
  rawMetadata: IAudioMetadata
): NormalizedAudioMetadata => {
  const metadata =
    rawMetadata.format?.container === "WAVE"
      ? fixWaveEncoding(rawMetadata)
      : rawMetadata;
  const { common } = metadata;
  return {
    ...metadata,
    common: {
      ...common,
      lyrics: lyricsToText(common.lyrics),
      comment: commentsToText(common.comment),
    },
  };
};

export interface ParsedTrackArtist {
  artistName: string;
  role: string;
  appearsAs: TrackArtistAppearance;
}

/**
 * Determine the track artists from parsed audio metadata.
 *
 * Vorbis comments (FLAC) distinguish ARTIST (the entity responsible for the
 * work — for a cover, the composer / original artist) from PERFORMER (who
 * actually performed this recording). The `music-metadata` library does not
 * map PERFORMER into its common model, so we read it from the native tags
 * ourselves (see https://github.com/funmusicplace/mirlo/issues/650).
 *
 * Logic: prefer PERFORMER. When both PERFORMER and ARTIST are present, the
 * PERFORMER is the primary artist and the ARTIST is credited as a secondary
 * "composer". When there is no PERFORMER, fall back to the common `artists`
 * field (which covers every other format and the common case where pop music
 * omits PERFORMER).
 */
type TrackArtistMetadata = Pick<IAudioMetadata, "native"> & {
  common: Pick<ICommonTagsResult, "artists">;
};

export const extractTrackArtists = (
  metadata: TrackArtistMetadata
): ParsedTrackArtist[] => {
  const nativeTags: ITag[] = Object.values(metadata.native ?? {}).flat();
  const valuesForTag = (id: string) =>
    nativeTags
      .filter((tag) => tag.id?.toUpperCase() === id)
      .map((tag) => tag.value)
      .filter((value): value is string => typeof value === "string" && !!value);

  const performers = valuesForTag("PERFORMER");

  if (performers.length > 0) {
    const composers = valuesForTag("ARTIST").filter(
      (composer) => !performers.includes(composer)
    );
    return [
      ...performers.map((artistName) => ({
        artistName,
        role: "",
        appearsAs: "MAIN" as const,
      })),
      ...composers.map((artistName) => ({
        artistName,
        role: "composer",
        appearsAs: "CREDITS_ONLY" as const,
      })),
    ];
  }

  return (metadata.common.artists ?? []).map((artistName) => ({
    artistName: artistName ?? "",
    role: "",
    appearsAs: "MAIN" as const,
  }));
};

export const convertMetaData = (
  p: ParsedItem,
  i: number,
  trackGroup: {
    tracks: Track[];
    releaseArtists?: ArtistLink[];
    defaultIsPreview?: boolean;
  }
) => {
  const releaseArtistNamed = (name: string) =>
    trackGroup.releaseArtists?.find(
      (link) => normalizeArtistName(link.name) === normalizeArtistName(name)
    );
  const parsedArtists = extractTrackArtists(p.metadata);
  const mainNames = parsedArtists
    .filter((artist) => artist.appearsAs === "MAIN")
    .map((artist) => artist.artistName);
  const mainArtistsAreTheReleaseArtists =
    mainNames.length > 0 &&
    mainNames.every((name) => releaseArtistNamed(name)) &&
    (trackGroup.releaseArtists ?? []).every((link) =>
      mainNames.some(
        (name) => normalizeArtistName(name) === normalizeArtistName(link.name)
      )
    );

  let title = p.metadata.common.title;

  if (!title) {
    title = p.file.name ?? "";
    title = title.replace(/\.wav$/, "");
  }

  let isrc = p.metadata.common.isrc?.[0];

  return {
    metadata: p.metadata,
    order: `${
      p.metadata.common.track.no && Number.isFinite(+p.metadata.common.track.no)
        ? Number(p.metadata.common.track.no)
        : trackGroup.tracks.length + i + 1
    }`,
    duration: p.metadata.format.duration,
    file: p.file,
    title: title,
    status: trackGroup.defaultIsPreview === false ? "must-own" : "preview",
    lyrics: p.metadata.common.lyrics,
    isrc: isrc,
    trackArtists: parsedArtists.map((artist, idx) => ({
      artistName: artist.artistName,
      role: artist.role,
      appearsAs:
        mainArtistsAreTheReleaseArtists && artist.appearsAs === "MAIN"
          ? ("CREDITS_ONLY" as const)
          : artist.appearsAs,
      order: idx,
      artistId: releaseArtistNamed(artist.artistName)?.artistId,
    })),
  } as TrackData;
};

export const parse = async (files: File[]): Promise<ParsedItem[]> => {
  const { parseBlob } = await import("music-metadata");
  const parsed = await Promise.all(
    files.map(async (file) => {
      try {
        const parsedFile = normalizeMetadata(await parseBlob(file));
        return {
          file,
          metadata: parsedFile,
        };
      } catch (e) {
        console.error("Error parsing metadata", e);
        return {
          file,
          metadata: {
            common: {
              title: file.name,
            } as ICommonTagsResult,
          } as NormalizedAudioMetadata,
        };
      }
    })
  );
  return parsed;
};

// Zip Import Utilities

const IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/tiff",
];

// Use the same audio formats as ACCEPTED_AUDIO
const AUDIO_MIME_TYPES = ACCEPTED_AUDIO.split(",").map((type) => type.trim());

const TEXT_EXTENSIONS = ["txt", "md", "rtf"];

const MAX_DESCRIPTION_BYTES = 50 * 1024; // 50 KB — "short" text file

const isTextDescriptionFile = (filename: string): boolean => {
  const ext = filename.split(".").pop()?.toLowerCase() || "";
  return TEXT_EXTENSIONS.includes(ext);
};

const readTextFile = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(reader.result as string);
    };
    reader.onerror = () => {
      reject(new Error("Failed to read text file"));
    };
    reader.readAsText(file, "utf-8");
  });
};

export const extractZipFiles = async (
  zipFile: File
): Promise<{ files: File[]; errorMessage?: string }> => {
  try {
    const JSZip = (await import("jszip")).default;
    const zip = new JSZip();
    const loaded = await zip.loadAsync(zipFile);

    const files: File[] = [];

    for (const [filename, fileData] of Object.entries(loaded.files)) {
      // Skip directories and macOS system files
      if (fileData.dir || filename.includes("__MACOSX")) {
        continue;
      }

      const blob = await fileData.async("blob");
      const file = new File([blob], filename, { type: blob.type });
      files.push(file);
    }

    return { files };
  } catch (error) {
    console.error("Error extracting zip", error);
    return {
      files: [],
      errorMessage: `Failed to extract zip file: ${error instanceof Error ? error.message : "Unknown error"}`,
    };
  }
};

export const sha256 = async (data: BufferSource) =>
  String.fromCharCode(
    ...new Uint8Array(await crypto.subtle.digest("SHA-256", data))
  );

const pictureToFile = (picture: IPicture) => {
  const extension = picture.format.replace(/^.*\//, "").replace("jpeg", "jpg");
  return new File([new Uint8Array(picture.data)], `embedded-art.${extension}`, {
    type: picture.format,
  });
};

export const prescanAudioFiles = async (
  files: File[]
): Promise<PreScanResult> => {
  const audioFiles: ExtractedAudioFile[] = [];
  const imageFiles: ExtractedImageFile[] = [];
  const downloadableContentFiles: ExtractedDownloadableContentFile[] = [];
  const invalidFiles: { name: string; reason: string }[] = [];
  let descriptionFromTextFile: string | undefined;

  // Separate audio and image files
  for (const file of files) {
    const mimeType = file.type || getMimeTypeFromExtension(file.name);
    if (AUDIO_MIME_TYPES.includes(mimeType)) {
      audioFiles.push({
        file,
        title: file.name,
        artists: [],
        trackNumber: null,
      });
    } else if (IMAGE_MIME_TYPES.includes(mimeType)) {
      imageFiles.push({ file, name: file.name });
    } else if (isTextDescriptionFile(file.name)) {
      // Pick the first short text file as a potential album description;
      // any other text files become downloadable content.
      if (
        descriptionFromTextFile === undefined &&
        file.size <= MAX_DESCRIPTION_BYTES
      ) {
        try {
          descriptionFromTextFile = await readTextFile(file);
        } catch (e) {
          console.error("Error reading text description file", e);
          downloadableContentFiles.push({ file, name: file.name });
        }
      } else {
        downloadableContentFiles.push({ file, name: file.name });
      }
    } else if (DOWNLOADABLE_CONTENT_MIME_TYPES.includes(mimeType)) {
      downloadableContentFiles.push({ file, name: file.name });
    } else {
      // Only flag as invalid if it's not a known system file
      if (!isSystemFile(file.name)) {
        invalidFiles.push({
          name: file.name,
          reason: "Unsupported file format",
        });
      }
    }
  }

  // Parse ID3 metadata for audio files
  const parsed = await parse(audioFiles.map((af) => af.file));
  const enhancedAudioFiles = audioFiles.map((af, idx) => {
    const metadata = parsed[idx];
    const title = metadata.metadata.common.title || af.file.name;
    const trackNumber = metadata.metadata.common.track.no
      ? Number(metadata.metadata.common.track.no)
      : null;
    const artists = extractTrackArtists(metadata.metadata).map(
      (artist) => artist.artistName
    );

    return {
      ...af,
      title,
      trackNumber,
      artists,
      duration: metadata.metadata.format.duration,
      isrc: metadata.metadata.common.isrc?.[0],
      lyrics: metadata.metadata.common.lyrics,
      genre: metadata.metadata.common.genre,
      album: metadata.metadata.common.album,
      releaseDate: metadata.metadata.common.date,
      license: metadata.metadata.common.license,
    };
  });

  const embeddedArtIndexes = new Map<string, number>();
  const artImageIndexes: (number | undefined)[] = [];
  const tracksInOrder = sortBy(
    enhancedAudioFiles.map((af, idx) => ({
      idx,
      trackNumber: af.trackNumber ?? Infinity,
      name: af.file.name,
    })),
    ["trackNumber", "name"]
  );
  for (const { idx } of tracksInOrder) {
    const picture = parsed[idx].metadata.common.picture?.[0];
    if (!picture) {
      continue;
    }
    let key = await sha256(new Uint8Array(picture.data)).catch(() => undefined);
    if (key === undefined || !embeddedArtIndexes.has(key)) {
      const file = pictureToFile(picture);
      let dataUrl: string;
      try {
        dataUrl = await fileToDataUrl(file);
      } catch (error) {
        console.error("Error converting embedded art to data URL", error);
        continue;
      }
      key ??= dataUrl;
      if (!embeddedArtIndexes.has(key)) {
        embeddedArtIndexes.set(key, imageFiles.length);
        imageFiles.push({ file, name: file.name, dataUrl, embedded: true });
      }
    }
    artImageIndexes[idx] = embeddedArtIndexes.get(key);
  }
  const audioFilesWithArt = enhancedAudioFiles.map((af, idx) => ({
    ...af,
    artImageIndex: artImageIndexes[idx],
  }));

  // Generate data URLs for images
  for (const imageFile of imageFiles) {
    if (imageFile.dataUrl) {
      continue;
    }
    try {
      const dataUrl = await fileToDataUrl(imageFile.file);
      imageFile.dataUrl = dataUrl;
    } catch (error) {
      console.error("Error converting image to data URL", error);
    }
  }

  return {
    audioFiles: audioFilesWithArt,
    imageFiles,
    downloadableContentFiles,
    invalidFiles,
    albumMeta: {
      title: parsed[0]?.metadata.common.album,
      year: parsed[0]?.metadata.common.year,
      date: parsed[0]?.metadata.common.date,
      label: parsed[0]?.metadata.common.label?.[0],
      genres: parsed[0]?.metadata.common.genre,
      albumArtist: parsed[0]?.metadata.common.albumartist,
      releaseDate: parsed[0]?.metadata.common.date,
      description:
        parsed[0]?.metadata.common.comment?.[0] ?? descriptionFromTextFile,
    },
  };
};

const getMimeTypeFromExtension = (filename: string): string => {
  const ext = filename.split(".").pop()?.toLowerCase() || "";
  const extMap: { [key: string]: string } = {
    flac: "audio/flac",
    wav: "audio/wav",
    aiff: "audio/aiff",
    aac: "audio/aac",
    m4a: "audio/x-m4a",
    mp3: "audio/mpeg",
    mp4: "audio/mp4",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    gif: "image/gif",
    tiff: "image/tiff",
    pdf: "application/pdf",
  };
  return extMap[ext] || "";
};

const isSystemFile = (filename: string): boolean => {
  const systemPatterns = [
    /^\.DS_Store$/,
    /^Thumbs\.db$/,
    /^desktop\.ini$/,
    /^\._/,
  ];
  return systemPatterns.some((pattern) => pattern.test(filename));
};

const fileToDataUrl = (file: Blob): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(reader.result as string);
    };
    reader.onerror = () => {
      reject(new Error("Failed to read file"));
    };
    reader.readAsDataURL(file);
  });
};
