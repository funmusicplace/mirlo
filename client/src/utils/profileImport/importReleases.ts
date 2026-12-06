import { ACCEPTED_AUDIO } from "components/ManageArtist/ManageTrackGroup/AlbumFormComponents/ReplaceTrackAudioInput";
import api from "services/api";

import { releaseSlug } from "./importedReleaseRecords";
import {
  entryExtension,
  entryName,
  fileFromEntry,
  ImportEntry,
} from "./importEntries";
import { rethrowRunError } from "./importErrors";
import {
  ImportIdentity,
  ImportRelease,
  ImportReleaseStatus,
  ImportSource,
} from "./importPlan";
import { releaseArtists, uploadTrack } from "./importTracks";

const UPLOADABLE_AUDIO_EXTENSIONS = ACCEPTED_AUDIO.split(",")
  .filter((type) => type.startsWith("."))
  .map((type) => type.slice(1));
const IMAGE_JOB_POLL_MS = 2000;
const IMAGE_JOB_TIMEOUT_MS = 3 * 60 * 1000;

type DraftReason =
  | "noCover"
  | "coverFailed"
  | "noTracks"
  | "failedTracks"
  | "publishFailed";

export type ReleaseReport = {
  trackGroupId?: number;
  title: string;
  failed: boolean;
  unsupportedFiles: string[];
  failedTracks: string[];
  tracksWithoutAudio: number;
  importedTracks?: number;
  draftReason?: DraftReason;
  alreadyImported?: boolean;
};

export type ExistingRelease = {
  id: number;
  title?: string | null;
  urlSlug: string;
  publishedAt?: string | null;
  cover?: { url?: string[] } | null;
  tracks: { id: number }[];
};

export type ImportOptions = {
  grantToSubscribers: boolean;
};

type CoverState = "ready" | "missing" | "failed";

export const isUploadableAudio = (entry: ImportEntry) =>
  UPLOADABLE_AUDIO_EXTENSIONS.includes(entryExtension(entry));

const RETRYABLE_DRAFT_REASONS: DraftReason[] = [
  "coverFailed",
  "failedTracks",
  "publishFailed",
];

export const alreadyImportedReport = (
  release: ImportRelease,
  trackGroupId: number
): ReleaseReport => ({
  trackGroupId,
  title: release.title ?? "",
  failed: false,
  unsupportedFiles: [],
  failedTracks: [],
  tracksWithoutAudio: 0,
  alreadyImported: true,
});

const isMissingAllAudio = (report: ReleaseReport) =>
  report.importedTracks === 0 && report.tracksWithoutAudio > 0;

export const isReleaseDone = (report: ReleaseReport) =>
  !report.failed &&
  report.failedTracks.length === 0 &&
  !isMissingAllAudio(report) &&
  !RETRYABLE_DRAFT_REASONS.includes(report.draftReason as DraftReason);

const waitForImageJob = async (jobId: string, signal: AbortSignal) => {
  const deadline = Date.now() + IMAGE_JOB_TIMEOUT_MS;
  while (Date.now() < deadline && !signal.aborted) {
    const { results } = await api.getMany<{ jobStatus: string }>(
      `jobs?queue=optimizeImage&ids=${jobId}`
    );
    const status = results[0]?.jobStatus;
    if (status === "completed" || status === "unknown") {
      return true;
    }
    if (status === "failed") {
      return false;
    }
    await new Promise((resolve) => setTimeout(resolve, IMAGE_JOB_POLL_MS));
  }
  return false;
};

const startOfToday = () =>
  new Date(new Date().toISOString().slice(0, 10)).toISOString();

const createRelease = async (artistId: number, release: ImportRelease) => {
  const body = {
    title: release.title ?? "",
    type: release.type ?? undefined,
    releaseDate: release.releaseDate ?? undefined,
    about: release.about ?? undefined,
    credits: release.credits ?? undefined,
    minPrice: release.price?.minPrice ?? undefined,
    suggestedPrice: release.price?.suggestedPrice ?? undefined,
    alreadyReleased: release.wasOnline || undefined,
  };
  const { result } = await api.post<unknown, { result: { id: number } }>(
    `manage/artists/${artistId}/trackGroups`,
    { ...body, urlSlug: releaseSlug(release), importOrigin: release.origin }
  );
  return result.id;
};

const preorderSettings = (release: ImportRelease) => {
  const isUpcoming =
    !!release.releaseDate && new Date(release.releaseDate) > new Date();
  const hasEndedOnItsOwn =
    !!release.releaseDate &&
    !isUpcoming &&
    release.scheduleEndOnReleaseDate !== false;
  return {
    isPreorder: release.isPreorder ? !hasEndedOnItsOwn : undefined,
    scheduleEndOnReleaseDate:
      release.isPreorder && isUpcoming
        ? (release.scheduleEndOnReleaseDate ?? true)
        : undefined,
    makeTracksPreviewableOnRelease:
      release.makeTracksPreviewableOnRelease ?? undefined,
  };
};

const applySettings = async (
  trackGroupId: number,
  release: ImportRelease,
  status: ImportReleaseStatus,
  identity: ImportIdentity
) => {
  await api.put(`manage/trackGroups/${trackGroupId}`, {
    catalogNumber: release.catalogNumber ?? undefined,
    upc: release.upc ?? undefined,
    coverImageAlt: release.coverDescription ?? undefined,
    coverCredit: release.coverCredit ?? undefined,
    defaultIsPreview: release.defaultIsPreview ?? undefined,
    isGettable: release.isGettable ?? undefined,
    ...preorderSettings(release),
    isPublic:
      status === "draft" ? (release.isPublic ?? true) : status !== "unlisted",
    trackGroupArtists: releaseArtists(release, identity),
  });
  if (release.tags.length > 0) {
    await api.put(`manage/trackGroups/${trackGroupId}/tags`, release.tags);
  }
};

const uploadCover = async (
  trackGroupId: number,
  release: ImportRelease,
  signal: AbortSignal
): Promise<CoverState> => {
  if (!release.cover) {
    return "missing";
  }
  try {
    const { result } = await api.uploadFile(
      `manage/trackGroups/${trackGroupId}/cover`,
      [await fileFromEntry(release.cover)]
    );
    const ready = result?.jobId
      ? await waitForImageJob(result.jobId, signal)
      : true;
    return ready ? "ready" : "failed";
  } catch (e) {
    rethrowRunError(e);
    return "failed";
  }
};

type ReleaseOutcome = {
  coverState: CoverState;
  importedTracks: number;
  hasFailedTracks: boolean;
};

const publish = async (
  trackGroupId: number,
  { release, options }: ReleaseImport,
  { coverState, importedTracks, hasFailedTracks }: ReleaseOutcome
): Promise<DraftReason | undefined> => {
  if (coverState === "failed") {
    return "coverFailed";
  }
  if (importedTracks === 0) {
    return "noTracks";
  }
  if (coverState === "missing") {
    return "noCover";
  }
  if (hasFailedTracks) {
    return "failedTracks";
  }
  const publishedAt =
    release.publishedAt ?? release.releaseDate ?? startOfToday();
  try {
    await api.put(`manage/trackGroups/${trackGroupId}`, {
      publishedAt,
      releaseDate: release.releaseDate ?? publishedAt,
      grantToSubscribers: release.wasOnline && options.grantToSubscribers,
    });
    return undefined;
  } catch (e) {
    rethrowRunError(e);
    return "publishFailed";
  }
};

type ReleaseImport = {
  artistId: number;
  identity: ImportIdentity;
  source: ImportSource;
  release: ImportRelease;
  status: ImportReleaseStatus;
  existing?: ExistingRelease;
  licenses: License[];
  options: ImportOptions;
  signal: AbortSignal;
  onTrack: (done: number, total: number) => void;
};

const prepareRelease = async ({
  artistId,
  identity,
  release,
  status,
  existing,
}: ReleaseImport) => {
  const trackGroupId = existing?.id ?? (await createRelease(artistId, release));
  for (const track of existing?.tracks ?? []) {
    await api.delete(`manage/tracks/${track.id}`);
  }
  await applySettings(trackGroupId, release, status, identity);
  return trackGroupId;
};

const coverStateFor = async (
  trackGroupId: number,
  { existing, release, signal }: ReleaseImport
): Promise<CoverState> =>
  existing?.cover?.url?.length
    ? "ready"
    : uploadCover(trackGroupId, release, signal);

const importReleaseTracks = async (
  trackGroupId: number,
  args: ReleaseImport,
  report: ReleaseReport
) => {
  const { release, source, identity, licenses, signal, onTrack } = args;
  const withAudio = release.tracks.filter((track) => track.audio);
  let importedTracks = 0;
  for (const [index, track] of withAudio.entries()) {
    signal.throwIfAborted();
    onTrack(index, withAudio.length);
    const audio = track.audio!;
    if (!isUploadableAudio(audio)) {
      report.unsupportedFiles.push(entryName(audio));
      continue;
    }
    try {
      await uploadTrack({
        trackGroupId,
        track,
        release,
        source,
        identity,
        licenses,
      });
      importedTracks += 1;
    } catch (e) {
      rethrowRunError(e);
      report.failedTracks.push(track.title ?? entryName(audio));
    }
  }
  onTrack(withAudio.length, withAudio.length);
  return importedTracks;
};

export const importRelease = async (
  args: ReleaseImport
): Promise<ReleaseReport> => {
  const { release, status, signal } = args;
  const report: ReleaseReport = {
    title: release.title ?? "",
    failed: false,
    unsupportedFiles: [],
    failedTracks: [],
    tracksWithoutAudio: release.tracks.filter((track) => !track.audio).length,
  };
  if (args.existing?.publishedAt) {
    return alreadyImportedReport(release, args.existing.id);
  }
  try {
    const trackGroupId = await prepareRelease(args);
    report.trackGroupId = trackGroupId;
    signal.throwIfAborted();
    const coverState = await coverStateFor(trackGroupId, args);
    signal.throwIfAborted();
    const importedTracks = await importReleaseTracks(
      trackGroupId,
      args,
      report
    );
    report.importedTracks = importedTracks;
    signal.throwIfAborted();

    if (status !== "draft") {
      report.draftReason = await publish(trackGroupId, args, {
        coverState,
        importedTracks,
        hasFailedTracks: report.failedTracks.length > 0,
      });
    } else if (coverState === "failed") {
      report.draftReason = "coverFailed";
    }
  } catch (e) {
    if (signal.aborted) {
      throw e;
    }
    rethrowRunError(e);
    report.failed = true;
  }
  return report;
};
