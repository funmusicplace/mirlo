import { AppError } from "./error";

/**
 * Audio formats we accept for upload, kept in sync with the client's
 * `ACCEPTED_AUDIO` list in
 * `client/src/components/ManageArtist/ManageTrackGroup/AlbumFormComponents/ReplaceTrackAudioInput.tsx`.
 *
 * The `accept` attribute on a file input is only a hint to the file picker —
 * drag-and-drop, the zip upload path, and any direct API call all bypass it —
 * so lossy files were reaching us and getting stored with a `.mp3` extension.
 * See #1403.
 */
export const ACCEPTED_AUDIO_EXTENSIONS = [
  "flac",
  "wav",
  "aif",
  "aiff",
  "aac",
  "m4a",
];

export const audioExtensionFromFilename = (filename?: string | null) => {
  const extension = filename?.split(".").pop()?.toLowerCase();

  // A filename with no dot at all yields the whole name back from `pop()`,
  // which the allowlist below rejects along with everything else unsupported.
  return extension && ACCEPTED_AUDIO_EXTENSIONS.includes(extension)
    ? extension
    : undefined;
};

export const unsupportedAudioFormatError = (filename?: string | null) =>
  new AppError({
    httpCode: 400,
    description: `"${
      filename ?? "This file"
    }" isn't a supported audio format. Please upload one of: ${ACCEPTED_AUDIO_EXTENSIONS.join(
      ", "
    ).toUpperCase()}.`,
  });

/**
 * Returns the normalized extension or throws a 400. Use at every point where a
 * caller-supplied filename decides what we store as `TrackAudio.fileExtension`.
 */
export const assertSupportedAudioExtension = (filename?: string | null) => {
  const extension = audioExtensionFromFilename(filename);

  if (!extension) {
    throw unsupportedAudioFormatError(filename);
  }

  return extension;
};

export const DOWNLOAD_FORMATS = [
  "flac",
  "wav",
  "alac",
  "opus",
  "128.opus",
  "320.mp3",
  "256.mp3",
  "128.mp3",
] as const;

export type FormatOptions = (typeof DOWNLOAD_FORMATS)[number];

export const isSupportedDownloadFormat = (
  format: unknown
): format is FormatOptions =>
  typeof format === "string" &&
  (DOWNLOAD_FORMATS as readonly string[]).includes(format);

export const assertSupportedDownloadFormat = (
  format: unknown
): FormatOptions => {
  if (!isSupportedDownloadFormat(format)) {
    throw new AppError({
      httpCode: 400,
      description: `"${format}" isn't a format we can generate. Please ask for one of: ${DOWNLOAD_FORMATS.join(
        ", "
      )}.`,
    });
  }

  return format;
};

export const LOSSLESS_DOWNLOAD_FORMATS = ["flac", "alac", "wav"] as const;

export type LosslessDownloadFormat = (typeof LOSSLESS_DOWNLOAD_FORMATS)[number];

export const FAIRCAMP_EXPORT_FORMATS: readonly LosslessDownloadFormat[] = [
  "flac",
];

export const isLosslessDownloadFormat = (
  format: unknown
): format is LosslessDownloadFormat =>
  typeof format === "string" &&
  (LOSSLESS_DOWNLOAD_FORMATS as readonly string[]).includes(format);

export type AudioMuxer = "flac" | "ipod" | "wav" | "aiff" | "mp3" | "opus";

export type TrackOutput = {
  muxer: AudioMuxer;
  audioCodec: string;
  extension: string;
  audioBitrate?: "320" | "256" | "128";
};

export type SourceAudio = {
  codec: string;
  bitsPerSample?: number | null;
  fileExtension?: string | null;
};

const MAX_INTEGER_BITS_FOR_LOSSLESS_ENCODE = 24;

const isPcm = (codec: string) => codec.startsWith("pcm_");

const isFloatPcm = (codec: string) => /^pcm_f(32|64)/.test(codec);

const isBigEndianPcm = (codec: string) => isPcm(codec) && codec.endsWith("be");

const isLosslessCodec = (codec: string) =>
  codec === "flac" || codec === "alac" || isPcm(codec);

const fitsLosslessEncode = (source: SourceAudio) =>
  isLosslessCodec(source.codec) &&
  !isFloatPcm(source.codec) &&
  (source.bitsPerSample ?? 0) <= MAX_INTEGER_BITS_FOR_LOSSLESS_ENCODE;

const AS_IS_BY_CODEC: Record<string, Omit<TrackOutput, "audioCodec">> = {
  flac: { muxer: "flac", extension: "flac" },
  alac: { muxer: "ipod", extension: "m4a" },
  aac: { muxer: "ipod", extension: "m4a" },
  mp3: { muxer: "mp3", extension: "mp3" },
};

const AS_IS_BY_EXTENSION: Record<string, Omit<TrackOutput, "audioCodec">> = {
  flac: { muxer: "flac", extension: "flac" },
  wav: { muxer: "wav", extension: "wav" },
  aif: { muxer: "aiff", extension: "aif" },
  aiff: { muxer: "aiff", extension: "aiff" },
  m4a: { muxer: "ipod", extension: "m4a" },
  aac: { muxer: "ipod", extension: "m4a" },
  mp3: { muxer: "mp3", extension: "mp3" },
};

const asIs = (source: SourceAudio): TrackOutput => {
  const byCodec = isPcm(source.codec)
    ? isBigEndianPcm(source.codec)
      ? { muxer: "aiff" as const, extension: "aiff" }
      : { muxer: "wav" as const, extension: "wav" }
    : AS_IS_BY_CODEC[source.codec];
  const container =
    byCodec ?? AS_IS_BY_EXTENSION[source.fileExtension?.toLowerCase() ?? ""];

  if (!container) {
    throw new Error(
      `No container to copy a ${source.codec} original with extension ${source.fileExtension}`
    );
  }

  return { ...container, audioCodec: "copy" };
};

const littleEndianPcmCodec = (source: SourceAudio) => {
  if (isPcm(source.codec)) {
    return source.codec.replace(/be$/, "le");
  }
  const bits = source.bitsPerSample ?? 16;
  return bits <= 16 ? "pcm_s16le" : bits <= 24 ? "pcm_s24le" : "pcm_s32le";
};

const lossyOutput = (format: FormatOptions): TrackOutput => {
  const [first, second] = format.split(".");
  const container = second ?? first;
  const audioBitrate = second ? (first as "320" | "256" | "128") : undefined;

  if (container === "mp3") {
    return {
      muxer: "mp3",
      audioCodec: "libmp3lame",
      extension: "mp3",
      audioBitrate,
    };
  }

  return { muxer: "opus", audioCodec: "opus", extension: "opus", audioBitrate };
};

export const chooseTrackOutput = (
  source: SourceAudio,
  format: FormatOptions
): TrackOutput => {
  if (!isLosslessDownloadFormat(format)) {
    return lossyOutput(format);
  }

  if (!isLosslessCodec(source.codec)) {
    return asIs(source);
  }

  if (format === "wav") {
    if (isPcm(source.codec) && !isBigEndianPcm(source.codec)) {
      return { muxer: "wav", audioCodec: "copy", extension: "wav" };
    }
    return {
      muxer: "wav",
      audioCodec: littleEndianPcmCodec(source),
      extension: "wav",
    };
  }

  const target =
    format === "flac"
      ? { muxer: "flac" as const, extension: "flac" }
      : { muxer: "ipod" as const, extension: "m4a" };

  if (source.codec === format) {
    return { ...target, audioCodec: "copy" };
  }

  if (!fitsLosslessEncode(source)) {
    return asIs(source);
  }

  return { ...target, audioCodec: format };
};

export const assertCatalogExportFormat = (
  format: unknown
): LosslessDownloadFormat => {
  if (!isLosslessDownloadFormat(format)) {
    throw new AppError({
      httpCode: 400,
      description: `"${format}" isn't an export format. Please ask for one of: ${LOSSLESS_DOWNLOAD_FORMATS.join(
        ", "
      )}.`,
    });
  }

  return format;
};
