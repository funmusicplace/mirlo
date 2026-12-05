import { describe, expect, test } from "vitest";

import {
  findImportedRecord,
  isDoneWith,
  slugConflicts,
} from "./importedReleaseRecords";
import { ImportRelease } from "./importPlan";

const release = (key: string, origin: string): ImportRelease => ({
  key,
  origin,
  title: key,
  urlSlug: key,
  status: "published",
  wasOnline: true,
  tags: [],
  artists: [],
  price: null,
  cover: null,
  tracks: [],
});

const record = (
  origin: string,
  overrides: { completedAt?: string | null; isDeleted?: boolean } = {}
) => ({
  trackGroupId: 1,
  origin,
  completedAt: null,
  isDeleted: false,
  ...overrides,
});

describe("import matching", () => {
  test("finds a release from an earlier import by its origin only", () => {
    const records = [record("faircamp:site/first")];
    expect(
      findImportedRecord(records, release("first", "faircamp:site/first"))
    ).toBe(records[0]);
    expect(
      findImportedRecord(records, release("demo", "faircamp:site/demo"))
    ).toBeUndefined();
  });

  test("leaves alone a release the import finished or the artist deleted", () => {
    expect(isDoneWith(record("a"))).toBe(false);
    expect(isDoneWith(record("a", { completedAt: "2026-12-05" }))).toBe(true);
    expect(isDoneWith(record("a", { isDeleted: true }))).toBe(true);
  });

  test("reports a slug taken by a release the artist made", () => {
    expect(
      slugConflicts(
        [
          release("demo", "faircamp:site/demo"),
          release("first", "faircamp:site/first"),
          release("new", "faircamp:site/new"),
        ],
        [{ urlSlug: "demo" }, { urlSlug: "first" }],
        [record("faircamp:site/first")]
      ).map((conflict) => conflict.key)
    ).toEqual(["demo"]);
  });
});
