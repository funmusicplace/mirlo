import { beforeEach, describe, expect, test, vi } from "vitest";

const {
  getMany,
  post: apiPost,
  put,
} = vi.hoisted(() => ({
  getMany: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
}));

vi.mock("services/api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  default: { getMany, post: apiPost, put },
}));

import { ImportPost } from "./importPlan";
import { importPosts, importedContent, postAudience } from "./importPosts";

const post = (overrides: Partial<ImportPost> = {}): ImportPost => ({
  key: "posts/one",
  origin: "mirlo:https://mirlo.example/post/1",
  title: "One",
  urlSlug: "one",
  publishedAt: "2025-01-01T00:00:00.000Z",
  isDraft: false,
  isPublic: false,
  minimumTier: null,
  tiers: [],
  content: null,
  featuredImage: null,
  featuredImageCredit: null,
  files: new Map(),
  players: [],
  ...overrides,
});

const tiers = [
  { id: 1, name: "Followers", isDefaultTier: true },
  { id: 2, name: "Friends", isDefaultTier: false },
];

describe("postAudience", () => {
  test("matches tiers by name and the follow tier by being the default", () => {
    expect(
      postAudience(
        post({
          tiers: [
            { name: "Friends", isFollowTier: false },
            { name: "follow", isFollowTier: true },
          ],
        }),
        tiers
      )
    ).toEqual({ tierIds: [2, 1], minimumTierId: undefined, allFound: true });
  });

  test("leaves the follow tier to the server and flags a tier it can't find", () => {
    expect(
      postAudience(
        post({ minimumTier: { name: "follow", isFollowTier: true } }),
        []
      )
    ).toEqual({ tierIds: [], minimumTierId: undefined, allFound: true });
    expect(
      postAudience(
        post({ minimumTier: { name: "Patrons", isFollowTier: false } }),
        tiers
      )
    ).toEqual({ tierIds: [], minimumTierId: undefined, allFound: false });
  });
});

describe("importedContent", () => {
  test("points images to their upload and players to the imported releases", () => {
    const content = importedContent(
      post({
        content:
          '<img src="images/a.png" data-image-id="old">' +
          '<iframe src="https://api.mirlo.example/widget/trackGroup/12"></iframe>' +
          '<iframe src="https://api.mirlo.example/widget/track/40"></iframe>' +
          '<iframe src="https://other.example/widget/track/40"></iframe>',
        players: [
          {
            type: "trackGroup",
            src: "https://api.mirlo.example/widget/trackGroup/12",
            releaseOrigin: "mirlo:https://mirlo.example/12",
          },
          {
            type: "track",
            src: "https://api.mirlo.example/widget/track/40",
            releaseOrigin: "mirlo:https://mirlo.example/12",
            order: 2,
            title: "Two",
          },
        ],
      }),
      new Map([["images/a.png", { src: "https://cdn/a.png", imageId: "new" }]]),
      new Map([
        [
          "mirlo:https://mirlo.example/12",
          {
            id: 300,
            tracks: [
              { id: 301, order: 1, title: "One" },
              { id: 302, order: 2, title: "Two" },
            ],
          },
        ],
      ])
    );

    expect(content).toContain('src="https://cdn/a.png"');
    expect(content).toContain('data-image-id="new"');
    expect(content).toContain('src="/widget/trackGroup/300"');
    expect(content).toContain('src="/widget/track/302"');
    expect(content).toContain('src="https://other.example/widget/track/40"');
  });
});

describe("importPosts", () => {
  const run = (posts: ImportPost[], signal = new AbortController().signal) =>
    importPosts({
      posts,
      artistId: 10,
      signal,
      onPost: () => undefined,
      onReport: () => undefined,
    });

  const records = (results: unknown[]) =>
    getMany.mockImplementation((url: string) => {
      if (url.includes("subscriptionTiers")) {
        return Promise.resolve({ results: tiers });
      }
      return Promise.resolve({
        results: url.includes("importedPosts") ? results : [],
      });
    });

  beforeEach(() => {
    vi.clearAllMocks();
    records([]);
    apiPost.mockResolvedValue({ result: { id: 70 } });
    put.mockResolvedValue({ result: {} });
  });

  test("creates the post with its address and audience, then publishes it", async () => {
    const [report] = await run([
      post({ minimumTier: { name: "Friends", isFollowTier: false } }),
    ]);

    expect(report).toEqual({ title: "One", failed: false, keptAsDraft: false });
    expect(apiPost).toHaveBeenCalledWith(
      "manage/artists/10/posts",
      expect.objectContaining({
        urlSlug: "one",
        alreadyPublished: true,
        minimumSubscriptionTierId: 2,
        postSubscriptionTierIds: [],
      })
    );
    const fill = put.mock.calls.find(([url]) => url === "manage/posts/70");
    expect(fill?.[1]).not.toHaveProperty("urlSlug");
    expect(fill?.[1]).not.toHaveProperty("postSubscriptionTierIds");
    expect(put).toHaveBeenLastCalledWith(
      "manage/artists/10/importedPosts/70/complete",
      { publish: true }
    );
  });

  test("keeps a published post whose tier is missing as a draft", async () => {
    const [report] = await run([
      post({ minimumTier: { name: "Patrons", isFollowTier: false } }),
    ]);

    expect(report.keptAsDraft).toBe(true);
    expect(put).toHaveBeenLastCalledWith(
      "manage/artists/10/importedPosts/70/complete",
      {}
    );
  });

  test("only reports the failure when marking the post done fails", async () => {
    put.mockImplementation((url: string) =>
      url.includes("importedPosts")
        ? Promise.reject(new Error("nope"))
        : Promise.resolve({ result: {} })
    );

    const [report] = await run([
      post({ minimumTier: { name: "Patrons", isFollowTier: false } }),
    ]);

    expect(report).toEqual({ title: "One", failed: true, keptAsDraft: false });
  });

  test("stops inside a post when the import is cancelled", async () => {
    const controller = new AbortController();
    apiPost.mockImplementation(() => {
      controller.abort();
      return Promise.resolve({ result: { id: 70 } });
    });

    await expect(run([post()], controller.signal)).rejects.toThrow();
    expect(put).not.toHaveBeenCalled();
  });

  test("leaves a post that was already imported alone", async () => {
    records([
      {
        postId: 70,
        origin: "mirlo:https://mirlo.example/post/1",
        completedAt: "2026-12-01T00:00:00.000Z",
      },
    ]);

    const [report] = await run([post()]);

    expect(report.alreadyImported).toBe(true);
    expect(apiPost).not.toHaveBeenCalled();
  });
});
