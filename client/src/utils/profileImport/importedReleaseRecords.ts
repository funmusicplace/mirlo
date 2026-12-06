import { slug } from "github-slugger";

import { TEMPORARY_SLUG_PREFIX } from "../../constants";

import { ImportRelease } from "./importPlan";

export type ImportedReleaseRecord = {
  trackGroupId: number;
  origin: string;
  completedAt: string | null;
  isDeleted: boolean;
};

const importSlug = (value: string) => slug(value.toLowerCase());

export const releaseSlug = (release: ImportRelease) =>
  (release.urlSlug && !release.urlSlug.startsWith(TEMPORARY_SLUG_PREFIX)
    ? importSlug(release.urlSlug)
    : importSlug(release.title ?? "")) || "untitled";

export const findImportedRecord = (
  records: ImportedReleaseRecord[],
  release: ImportRelease
) => records.find((record) => record.origin === release.origin);

export const isDoneWith = (record: ImportedReleaseRecord) =>
  !!record.completedAt || record.isDeleted;

export const slugConflicts = (
  releases: ImportRelease[],
  existing: { urlSlug?: string }[],
  records: ImportedReleaseRecord[]
) =>
  releases.filter(
    (release) =>
      !findImportedRecord(records, release) &&
      existing.some((candidate) => candidate.urlSlug === releaseSlug(release))
  );
