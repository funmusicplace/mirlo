import { slug } from "github-slugger";

import { TEMPORARY_SLUG_PREFIX } from "../../constants";

import { ImportRelease } from "./importPlan";

export type ImportedReleaseRecord = {
  trackGroupId: number;
  origin: string;
  completedAt: string | null;
  isDeleted: boolean;
};

export const importSlug = (value: string) => slug(value.toLowerCase());

export const releaseSlug = (release: ImportRelease) =>
  (release.urlSlug && !release.urlSlug.startsWith(TEMPORARY_SLUG_PREFIX)
    ? importSlug(release.urlSlug)
    : importSlug(release.title ?? "")) || "untitled";

const recordsOf = (records: ImportedReleaseRecord[], release: ImportRelease) =>
  records.filter((record) => record.origin === release.origin);

export const findImportedRecord = (
  records: ImportedReleaseRecord[],
  release: ImportRelease
) => recordsOf(records, release).find((record) => !record.isDeleted);

export const isDoneWith = (record: { completedAt: string | null }) =>
  !!record.completedAt;

export const deletedBefore = (
  releases: ImportRelease[],
  records: ImportedReleaseRecord[]
) =>
  releases.filter(
    (release) =>
      recordsOf(records, release).length > 0 &&
      !findImportedRecord(records, release)
  );

export const slugConflicts = (
  releases: ImportRelease[],
  existing: { urlSlug?: string }[],
  records: ImportedReleaseRecord[]
) =>
  releases.filter(
    (release) =>
      recordsOf(records, release).length === 0 &&
      existing.some((candidate) => candidate.urlSlug === releaseSlug(release))
  );
