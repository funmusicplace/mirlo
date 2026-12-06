import { describe, expect, test } from "vitest";

import {
  deletedBefore,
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

  test("leaves alone a release the import finished", () => {
    expect(isDoneWith(record("a"))).toBe(false);
    expect(isDoneWith(record("a", { completedAt: "2026-12-05" }))).toBe(true);
  });

  test("looks past a release the artist deleted", () => {
    const deleted = record("faircamp:site/first", { isDeleted: true });
    const live = { ...record("faircamp:site/first"), trackGroupId: 2 };
    const first = release("first", "faircamp:site/first");

    expect(findImportedRecord([deleted, live], first)).toBe(live);
    expect(findImportedRecord([live, deleted], first)).toBe(live);
    expect(findImportedRecord([deleted], first)).toBeUndefined();
  });

  test("lists the releases deleted after a previous import", () => {
    const releases = [
      release("first", "faircamp:site/first"),
      release("again", "faircamp:site/again"),
      release("new", "faircamp:site/new"),
    ];
    const records = [
      record("faircamp:site/first", { isDeleted: true }),
      record("faircamp:site/again", { isDeleted: true }),
      { ...record("faircamp:site/again"), trackGroupId: 2 },
    ];

    expect(
      deletedBefore(releases, records).map((deleted) => deleted.key)
    ).toEqual(["first"]);
  });

  test("reports a slug taken by a release the artist made", () => {
    expect(
      slugConflicts(
        [
          release("demo", "faircamp:site/demo"),
          release("first", "faircamp:site/first"),
          release("new", "faircamp:site/new"),
        ],
        [{ urlSlug: "demo" }, { urlSlug: "first" }, { urlSlug: "new" }],
        [
          record("faircamp:site/first"),
          record("faircamp:site/new", { isDeleted: true }),
        ]
      ).map((conflict) => conflict.key)
    ).toEqual(["demo"]);
  });
});
