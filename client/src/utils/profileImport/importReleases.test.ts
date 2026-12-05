import { describe, expect, test, vi } from "vitest";

import { ImportRelease } from "./importPlan";
import { importRelease, isReleaseDone } from "./importReleases";

const api = vi.hoisted(() => ({
  delete: vi.fn().mockResolvedValue({}),
  put: vi.fn().mockResolvedValue({}),
  post: vi.fn().mockResolvedValue({ result: { id: 5 } }),
}));

vi.mock("services/api", () => ({ default: api }));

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

describe("import results", () => {
  test("keeps a release open while something can still be retried", () => {
    const report = {
      title: "A",
      failed: false,
      unsupportedFiles: [],
      failedTracks: [],
      tracksWithoutAudio: 0,
    };
    expect(isReleaseDone(report)).toBe(true);
    expect(isReleaseDone({ ...report, draftReason: "noCover" })).toBe(true);
    expect(isReleaseDone({ ...report, draftReason: "coverFailed" })).toBe(
      false
    );
    expect(isReleaseDone({ ...report, failedTracks: ["b"] })).toBe(false);
    expect(isReleaseDone({ ...report, failed: true })).toBe(false);
    expect(
      isReleaseDone({ ...report, importedTracks: 0, tracksWithoutAudio: 2 })
    ).toBe(false);
    expect(
      isReleaseDone({ ...report, importedTracks: 1, tracksWithoutAudio: 2 })
    ).toBe(true);
  });
});

describe("resuming a release", () => {
  test("sends every track again into a release the import left unfinished", async () => {
    const report = await importRelease({
      artistId: 3,
      identity: { artistId: 3, name: "Tralala", names: ["Tralala"] },
      source: "mirlo",
      release: release("first", "mirlo:first"),
      status: "draft",
      existing: {
        id: 7,
        urlSlug: "first",
        cover: { url: ["cover.webp"] },
        tracks: [{ id: 11 }, { id: 12 }],
      },
      licenses: [],
      options: { grantToSubscribers: false },
      signal: new AbortController().signal,
      onTrack: () => undefined,
    });

    expect(report.failed).toBe(false);
    expect(api.delete.mock.calls).toEqual([
      ["manage/tracks/11"],
      ["manage/tracks/12"],
    ]);
  });
});

describe("creating a release", () => {
  test("marks a release that was already out at the source as announced", async () => {
    const importOne = (wasOnline: boolean) =>
      importRelease({
        artistId: 3,
        identity: { artistId: 3, name: "Tralala", names: ["Tralala"] },
        source: "mirlo",
        release: { ...release("first", "mirlo:first"), wasOnline },
        status: "draft",
        licenses: [],
        options: { grantToSubscribers: false },
        signal: new AbortController().signal,
        onTrack: () => undefined,
      });

    await importOne(true);
    await importOne(false);

    expect(api.post.mock.calls.map(([, body]) => body.alreadyReleased)).toEqual(
      [true, undefined]
    );
  });
});
