import { QueryClient } from "@tanstack/react-query";
import api from "services/api";

import {
  findImportedRecord,
  ImportedReleaseRecord,
  isDoneWith,
} from "./importedReleaseRecords";
import { rethrowRunError } from "./importErrors";
import {
  ImportPlan,
  ImportRelease,
  ImportReleaseStatus,
  ImportSession,
} from "./importPlan";
import { importPosts, PostReport } from "./importPosts";
import { createProfile, importProfile, ProfileReport } from "./importProfile";
import {
  alreadyImportedReport,
  ExistingRelease,
  importRelease,
  ImportOptions,
  isReleaseDone,
  ReleaseReport,
} from "./importReleases";

export type ImportTarget =
  | { kind: "new"; name: string }
  | { kind: "existing"; artistId: number; name: string };

export type ExistingImportTarget = Extract<ImportTarget, { kind: "existing" }>;

export type ImportedProfile = { id: number; name: string };

export type ImportProgress =
  | { step: "profile" }
  | { step: "post"; index: number; total: number; title: string }
  | {
      step: "release";
      index: number;
      total: number;
      title: string;
      track: number;
      trackCount: number;
    };

export type ImportReport = {
  profile?: ProfileReport;
  releases: ReleaseReport[];
  posts?: PostReport[];
};

export type ImportResult = ImportReport & {
  artistId: number;
  profile: ProfileReport;
  posts: PostReport[];
};

const markDone = async (artistId: number, report: ReleaseReport) => {
  if (!report.trackGroupId || !isReleaseDone(report)) {
    return;
  }
  try {
    await api.put(
      `manage/artists/${artistId}/importedReleases/${report.trackGroupId}/complete`,
      {}
    );
  } catch (e) {
    rethrowRunError(e);
  }
};

const postsToImport = (plan: ImportPlan, includeMusic: boolean) =>
  includeMusic ? (plan.posts ?? []) : [];

export const defaultStatuses = (releases: ImportRelease[]) =>
  Object.fromEntries(releases.map((release) => [release.key, release.status]));

export const runImport = async ({
  plan,
  includeMusic,
  statuses,
  skipped,
  options,
  target,
  userId,
  queryClient,
  session,
  signal,
  onProfile,
  onProgress,
  onReport,
}: {
  plan: ImportPlan;
  includeMusic: boolean;
  statuses: Record<string, ImportReleaseStatus>;
  skipped: string[];
  options: ImportOptions;
  target: ImportTarget;
  userId: number;
  queryClient: QueryClient;
  session: ImportSession;
  signal: AbortSignal;
  onProfile: (profile: ImportedProfile) => void;
  onProgress: (progress: ImportProgress) => void;
  onReport: (report: ImportReport) => void;
}): Promise<ImportResult> => {
  onProgress({ step: "profile" });
  const artistId =
    target.kind === "existing"
      ? target.artistId
      : await createProfile(target.name, userId);
  onProfile({ id: artistId, name: target.name });
  if (target.kind === "new") {
    session.pendingProfileId = artistId;
  }
  const isNewProfile = session.pendingProfileId === artistId;
  const profile = await importProfile({
    queryClient,
    artistId,
    profile: { ...plan.profile, name: target.name },
    isNewProfile,
    signal,
  });
  if (isNewProfile && profile.failedSteps.length === 0) {
    session.pendingProfileId = undefined;
  }

  const releases: ReleaseReport[] = [];
  const addRelease = (report: ReleaseReport) => {
    releases.push(report);
    onReport({ profile, releases: [...releases] });
  };
  onReport({ profile, releases: [] });
  if (includeMusic && plan.releases.length > 0) {
    const [{ results: licenses }, { results: existing }, { results: records }] =
      await Promise.all([
        api.getMany<License>("licenses"),
        api.getMany<ExistingRelease>(`manage/artists/${artistId}/trackGroups`),
        api.getMany<ImportedReleaseRecord>(
          `manage/artists/${artistId}/importedReleases`
        ),
      ]);
    const identity = {
      artistId,
      name: target.name,
      names: [target.name, plan.profile.name],
    };

    for (const [index, release] of plan.releases.entries()) {
      signal.throwIfAborted();
      if (skipped.includes(release.key)) {
        continue;
      }
      const record = findImportedRecord(records, release);
      if (record && isDoneWith(record)) {
        addRelease(alreadyImportedReport(release, record.trackGroupId));
        continue;
      }
      const title = release.title ?? "";
      const report = await importRelease({
        artistId,
        identity,
        source: plan.source,
        release,
        status: statuses[release.key] ?? release.status,
        existing: existing.find(
          (candidate) => candidate.id === record?.trackGroupId
        ),
        licenses,
        options,
        signal,
        onTrack: (track, trackCount) =>
          onProgress({
            step: "release",
            index,
            total: plan.releases.length,
            title,
            track,
            trackCount,
          }),
      });
      addRelease(report);
      await markDone(artistId, report);
    }
  }

  const planPosts = postsToImport(plan, includeMusic);
  const done: PostReport[] = [];
  const posts = await importPosts({
    posts: planPosts,
    artistId,
    signal,
    onPost: (index, title) =>
      onProgress({ step: "post", index, total: planPosts.length, title }),
    onReport: (report) => {
      done.push(report);
      onReport({ profile, releases, posts: [...done] });
    },
  });

  return { artistId, profile, releases, posts };
};
