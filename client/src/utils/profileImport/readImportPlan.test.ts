// @vitest-environment node
import { describe, expect, test } from "vitest";

import {
  entriesFromFolder,
  entriesFromZip,
  ImportEntry,
} from "./importEntries";
import { EmptyImportError, readImportPlan } from "./readImportPlan";

const entries = (files: Record<string, string>): ImportEntry[] =>
  Object.entries(files).map(([path, content]) => ({
    path,
    size: content.length,
    read: async () => new Blob([content]),
  }));

const zipFile = async (name: string, files: Record<string, string>) => {
  const { BlobWriter, TextReader, ZipWriter } =
    await import("@zip.js/zip.js/lib/zip-core-native.js");
  const writer = new ZipWriter(new BlobWriter("application/zip"));
  for (const [path, content] of Object.entries(files)) {
    await writer.add(path, new TextReader(content));
  }
  return new File([await writer.close()], name);
};

const mirloJson = (releases: unknown[] = []) =>
  JSON.stringify({
    formatVersion: 1,
    profile: {
      name: "Tralala",
      urlSlug: "tralala",
      shortDescription: "Short",
      bio: "Long",
      location: "Lyon",
      locationTags: [{ city: "Lyon", region: null, country: "France" }],
      links: [{ url: "https://tralala.example", label: null, type: null }],
      colors: { primary: "#000000" },
      sectionTitles: null,
      tileBackgroundImage: false,
      announcementText: null,
      merchStoreUrl: null,
      tourDates: [],
      avatar: "Tralala/avatar.webp",
      background: "background.webp",
    },
    releases,
  });

const exportedRelease = {
  folder: "Tralala - First",
  title: "First",
  urlSlug: "first",
  type: "ALBUM",
  releaseDate: "2024-01-02T00:00:00.000Z",
  published: true,
  isPublic: false,
  isPreorder: false,
  about: null,
  credits: null,
  catalogNumber: null,
  upc: null,
  coverDescription: "A bird",
  coverCredit: null,
  tags: ["folk"],
  artists: [{ name: "Tralala" }],
  price: { currency: "eur", minPrice: 500, suggestedPrice: 800 },
  tracks: [
    {
      order: 2,
      title: "Second",
      audioFileName: "2-Second",
      description: null,
      lyrics: null,
      isrc: null,
      iswc: null,
      license: null,
      minPrice: null,
      allowIndividualSale: null,
      artists: [{ name: "Guest", role: "voice", appearsAs: "FEATURED" }],
    },
    {
      order: 1,
      title: "First song",
      audioFileName: "1-First song",
      description: null,
      lyrics: null,
      isrc: null,
      iswc: null,
      license: null,
      minPrice: null,
      allowIndividualSale: null,
      artists: [],
    },
  ],
};

describe("readImportPlan from a Mirlo export", () => {
  test("maps the profile, releases, covers and track files", async () => {
    const plan = await readImportPlan(
      entries({
        "mirlo.json": mirloJson([exportedRelease]),
        "background.webp": "bg",
        "Tralala/avatar.webp": "avatar",
        "Tralala/artist.eno": "name: Tralala",
        "Tralala - First/1-First song.flac": "a",
        "Tralala - First/2-Second.flac": "b",
        "Tralala - First/cover.webp": "webp",
        "Tralala - First/cover.jpg": "jpg",
        "Tralala - First/multitrack.eno": "title: First",
      })
    );

    expect(plan.source).toBe("mirlo");
    expect(plan.profile.name).toBe("Tralala");
    expect(plan.profile.avatar?.path).toBe("Tralala/avatar.webp");
    expect(plan.profile.background?.path).toBe("background.webp");
    const [release] = plan.releases;
    expect(release.status).toBe("unlisted");
    expect(release.cover?.path).toBe("Tralala - First/cover.jpg");
    expect(
      release.tracks.map((track) => [track.title, track.audio?.path])
    ).toEqual([
      ["Second", "Tralala - First/2-Second.flac"],
      ["First song", "Tralala - First/1-First song.flac"],
    ]);
    expect(release.tracks[0].artists).toEqual([
      { name: "Guest", role: "voice", appearsAs: "FEATURED" },
    ]);
  });

  test("finds a folder whose trailing space was dropped on extraction", async () => {
    const plan = await readImportPlan(
      entries({
        "mirlo.json": mirloJson([
          { ...exportedRelease, folder: "Tralala - First " },
        ]),
        "Tralala - First/1-First song.flac": "a",
        "Tralala - First/cover.jpg": "jpg",
      })
    );

    expect(plan.releases[0].cover?.path).toBe("Tralala - First/cover.jpg");
    expect(plan.releases[0].tracks[1].audio?.path).toBe(
      "Tralala - First/1-First song.flac"
    );
  });

  test("keeps releases that have no folder, without audio", async () => {
    const plan = await readImportPlan(
      entries({
        "mirlo.json": mirloJson([
          { ...exportedRelease, folder: null, published: false },
        ]),
      })
    );

    expect(plan.releases[0].status).toBe("draft");
    expect(plan.releases[0].tracks.every((track) => !track.audio)).toBe(true);
  });

  test("finds each track by its audio file name, never taking an extra", async () => {
    const track = exportedRelease.tracks[0];
    const plan = await readImportPlan(
      entries({
        "mirlo.json": mirloJson([
          {
            ...exportedRelease,
            tracks: [
              { ...track, order: 1, title: "A", audioFileName: "1-A" },
              { ...track, order: 1, title: "B", audioFileName: "1-B" },
              { ...track, order: 2, title: "No audio", audioFileName: null },
              { ...track, order: 3, title: "Lost", audioFileName: "3-Lost" },
            ],
          },
        ]),
        "Tralala - First/1-B.wav": "b",
        "Tralala - First/1-A.flac": "a",
        "Tralala - First/2-Bonus.flac": "extra",
      })
    );

    expect(
      plan.releases[0].tracks.map((item) => [item.title, item.audio?.path])
    ).toEqual([
      ["A", "Tralala - First/1-A.flac"],
      ["B", "Tralala - First/1-B.wav"],
      ["No audio", undefined],
      ["Lost", undefined],
    ]);
  });

  test("keeps a pre-order a pre-order, whatever its release date", async () => {
    const plan = await readImportPlan(
      entries({
        "mirlo.json": mirloJson([
          {
            ...exportedRelease,
            isPublic: true,
            isPreorder: true,
            scheduleEndOnReleaseDate: true,
            releaseDate: "2999-01-01T00:00:00.000Z",
          },
        ]),
      })
    );

    expect(plan.releases[0]).toMatchObject({
      status: "published",
      wasOnline: true,
      isPreorder: true,
      scheduleEndOnReleaseDate: true,
    });
  });

  test("identifies a release by its instance and id, or its slug in older exports", async () => {
    const json = JSON.parse(
      mirloJson([{ ...exportedRelease, id: 12 }, exportedRelease])
    );
    const plan = await readImportPlan(
      entries({
        "mirlo.json": JSON.stringify({
          ...json,
          instance: { url: "https://mirlo.example" },
        }),
      })
    );

    expect(plan.releases.map((release) => release.origin)).toEqual([
      "mirlo:https://mirlo.example/12",
      "mirlo:https://mirlo.example/first",
    ]);
  });

  test("reads the posts with their files", async () => {
    const json = JSON.parse(mirloJson());
    const plan = await readImportPlan(
      entries({
        "mirlo.json": JSON.stringify({
          ...json,
          instance: { url: "https://mirlo.example" },
          posts: [
            {
              id: 7,
              folder: "posts/2025-06-10 Studio",
              title: "Studio",
              urlSlug: "studio",
              publishedAt: "2025-06-10T10:00:00.000Z",
              isDraft: false,
              isPublic: false,
              minimumSubscriptionTier: { name: "Friends", isFollowTier: false },
              subscriptionTiers: [],
              content: '<p>Hi</p><img src="images/a.png">',
              featuredImage: "featured.jpg",
              featuredImageCredit: null,
              players: [
                {
                  type: "trackGroup",
                  src: "https://api.mirlo.example/widget/trackGroup/12",
                  releaseId: 12,
                },
              ],
            },
          ],
        }),
        "posts/2025-06-10 Studio/featured.jpg": "jpg",
        "posts/2025-06-10 Studio/images/a.png": "png",
        "posts/2025-06-10 Studio/index.md": "md",
      })
    );

    const [post] = plan.posts!;
    expect(post).toMatchObject({
      origin: "mirlo:https://mirlo.example/post/7",
      title: "Studio",
      minimumTier: { name: "Friends", isFollowTier: false },
      players: [
        {
          type: "trackGroup",
          src: "https://api.mirlo.example/widget/trackGroup/12",
          releaseOrigin: "mirlo:https://mirlo.example/12",
        },
      ],
    });
    expect([...post.files.keys()].sort()).toEqual([
      "featured.jpg",
      "images/a.png",
      "index.md",
    ]);
  });

  test("keeps the visibility of a release that was never published", async () => {
    const plan = await readImportPlan(
      entries({
        "mirlo.json": mirloJson([
          { ...exportedRelease, published: false, isPublic: false },
        ]),
      })
    );

    expect(plan.releases[0]).toMatchObject({
      status: "draft",
      wasOnline: false,
      isPublic: false,
    });
  });

  test("leaves out drafts that never got a title or tracks", async () => {
    const plan = await readImportPlan(
      entries({
        "mirlo.json": mirloJson([
          {
            ...exportedRelease,
            folder: null,
            title: "",
            urlSlug: "mi-temp-slug-new-album-1",
            published: false,
            tracks: [],
          },
          { ...exportedRelease, urlSlug: null },
        ]),
      })
    );

    expect(plan.releases).toHaveLength(1);
    expect(plan.releases[0].title).toBe("First");
    expect(plan.releases[0].origin).toMatch(/\/1$/);
  });

  test("refuses a newer export format", async () => {
    await expect(
      readImportPlan(
        entries({
          "mirlo.json": JSON.stringify({
            formatVersion: 2,
            profile: { name: "x" },
          }),
        })
      )
    ).rejects.toThrow("unsupported");
  });
});

describe("readImportPlan from a Faircamp site", () => {
  const site = {
    "site.eno":
      "title: My site\n*.price: EUR 4+\n*.download_access: paycurtain",
    "me/artist.eno": [
      "name: Tralala",
      "permalink: tralala-music",
      "links:",
      "- Bandcamp https://tralala.bandcamp.com",
      "theme.dark:",
      "background_image = ../bg.jpg",
      "-- more",
      "Bio",
      "-- more",
    ].join("\n"),
    "me/portrait.jpg": "avatar",
    "bg.jpg": "bg",
    "First/release.eno": [
      "title: First album",
      "permalink: first-album",
      "released: 2023-05-06",
      "visibility: unlisted",
      "cover: front.png",
    ].join("\n"),
    "First/front.png": "cover",
    "First/02 b.flac": "b",
    "First/01 a.flac": "a",
    "Second/03 - Song/track.eno": "title: Nested song",
    "Second/03 - Song/song.wav": "c",
    "Second/multitrack.eno": "price: USD 2\nartists:\n- Tralala\n- Friend",
    "Loose/x.mp3": "d",
  };

  test("reads the artist, the releases and inherited settings", async () => {
    const plan = await readImportPlan(entries(site));

    expect(plan.source).toBe("faircamp");
    expect(plan.profile).toMatchObject({
      name: "Tralala",
      urlSlug: "tralala-music",
      bio: "Bio",
      links: [{ url: "https://tralala.bandcamp.com", label: "Bandcamp" }],
    });
    expect(plan.profile.avatar?.path).toBe("me/portrait.jpg");
    expect(plan.profile.background?.path).toBe("bg.jpg");

    const byKey = Object.fromEntries(
      plan.releases.map((release) => [release.key, release])
    );
    expect(Object.keys(byKey).sort()).toEqual(["First", "Loose", "Second"]);
    expect(byKey.First).toMatchObject({
      title: "First album",
      urlSlug: "first-album",
      releaseDate: "2023-05-06T00:00:00.000Z",
      status: "unlisted",
      artists: [{ name: "Tralala" }],
      wasOnline: true,
      price: { currency: "eur", minPrice: 400 },
    });
    expect(byKey.First.cover?.path).toBe("First/front.png");
    expect(byKey.First.tracks.map((track) => track.audio?.path)).toEqual([
      "First/01 a.flac",
      "First/02 b.flac",
    ]);
    expect(byKey.Second).toMatchObject({
      title: "Second",
      artists: [{ name: "Tralala" }, { name: "Friend" }],
      price: { currency: "usd", minPrice: 200 },
    });
    expect(byKey.Second.tracks).toMatchObject([
      { order: 1, title: "Nested song" },
    ]);
    expect(byKey.Loose.title).toBe("Loose");
  });

  test("identifies a release by its site and permalink", async () => {
    const plan = await readImportPlan(entries(site));

    expect(
      plan.releases.find((release) => release.key === "First")?.origin
    ).toBe("faircamp:My site/first-album");
  });

  test("makes a release downloadable only when Faircamp lets it be downloaded", async () => {
    const release = (manifest: string) =>
      readImportPlan(
        entries({
          "site.eno": "*.download_formats: flac",
          "A/release.eno": `title: A
${manifest}`,
          "A/01 a.flac": "a",
        })
      ).then((plan) => plan.releases[0].isGettable);

    expect(await release("download_access: free")).toBe(true);
    expect(await release("download_access: paycurtain")).toBe(true);
    expect(await release("download_access: code")).toBe(false);
    expect(await release("download_access: external")).toBe(false);
    expect(await release("download_access: disabled")).toBe(false);
    expect(
      (
        await readImportPlan(
          entries({ "A/release.eno": "title: A", "A/01 a.flac": "a" })
        )
      ).releases[0].isGettable
    ).toBe(false);
  });

  test("only takes a price behind a paycurtain", async () => {
    const plan = await readImportPlan(
      entries({
        "site.eno": "*.price: EUR 4+",
        "A/release.eno": "title: A",
        "A/01 a.flac": "a",
        "B/release.eno": "title: B\ndownload_access: paycurtain",
        "B/01 b.flac": "b",
      })
    );

    expect(plan.releases.map((release) => release.price)).toEqual([
      null,
      { currency: "eur", minPrice: 400, suggestedPrice: null },
    ]);
  });

  test("lists every artist of a site with several", async () => {
    const plan = await readImportPlan(
      entries({
        ...site,
        "friend/artist.eno": "name: Friend",
      })
    );

    expect(plan.siteArtists?.sort()).toEqual(["Friend", "Tralala"]);
  });

  test("imports an upcoming Faircamp release as a new draft", async () => {
    const plan = await readImportPlan(
      entries({
        "Soon/release.eno": ["title: Soon", "released: 2999-01-01"].join("\n"),
        "Soon/01 a.flac": "a",
      })
    );

    expect(plan.releases[0]).toMatchObject({
      status: "draft",
      wasOnline: false,
    });
  });

  test("reads mirlo.json whenever it is there", async () => {
    expect(
      (await readImportPlan(entries({ ...site, "mirlo.json": mirloJson() })))
        .source
    ).toBe("mirlo");
    await expect(
      readImportPlan(entries({ "notes.txt": "x" }))
    ).rejects.toBeInstanceOf(EmptyImportError);
  });

  test("never reads a release nested in another release as a track", async () => {
    const plan = await readImportPlan(
      entries({
        "Album/release.eno": "title: Album",
        "Album/03 a.flac": "a",
        "Album/Bonus/release.eno": "title: Bonus",
        "Album/Bonus/01 b.flac": "b",
        "Album/02 - Second/track.eno": "title: Second",
        "Album/02 - Second/z.flac": "c",
        "Album/01 - First/track.eno": "title: First",
        "Album/01 - First/y.flac": "d",
      })
    );

    const byKey = Object.fromEntries(
      plan.releases.map((release) => [release.key, release])
    );
    expect(Object.keys(byKey).sort()).toEqual(["Album", "Album/Bonus"]);
    expect(byKey.Album.tracks.map((track) => track.audio?.path)).toEqual([
      "Album/01 - First/y.flac",
      "Album/02 - Second/z.flac",
      "Album/03 a.flac",
    ]);
  });
});

describe("import entries", () => {
  test("reads a zip whose files sit in a top folder", async () => {
    const archive = await zipFile("Export.zip", {
      "Export/mirlo.json": mirloJson(),
      "Export/background.webp": "bg",
      "__MACOSX/Export/._mirlo.json": "junk",
    });

    const files = await entriesFromZip(archive);

    expect(files.map((file) => file.path).sort()).toEqual([
      "background.webp",
      "mirlo.json",
    ]);
    const json = files.find((file) => file.path === "mirlo.json")!;
    expect(JSON.parse(await (await json.read()).text()).profile.name).toBe(
      "Tralala"
    );
  });

  const file = (path: string) => {
    const value = new File(["x"], path.split("/").pop()!);
    Object.defineProperty(value, "webkitRelativePath", { value: path });
    return value;
  };

  test("names a release after its folder when there is no site manifest", async () => {
    const plan = await readImportPlan(
      entriesFromFolder([file("Album A/01 a.flac"), file("Album A/02 b.flac")])
    );

    expect(plan.releases[0]).toMatchObject({
      title: "Album A",
      origin: "faircamp:/Album A",
    });
  });

  test("names a release after a zip holding loose tracks", async () => {
    const archive = await zipFile("Album B.zip", { "01 a.flac": "a" });

    const plan = await readImportPlan(await entriesFromZip(archive));

    expect(plan.releases[0]).toMatchObject({
      title: "Album B",
      origin: "faircamp:/Album B",
    });
  });

  test("keeps release origins whatever a site without manifest is packed in", async () => {
    const archive = await zipFile("Archive (1).zip", {
      "A/01 a.flac": "a",
      "B/01 b.flac": "b",
    });

    const plan = await readImportPlan(await entriesFromZip(archive));

    expect(plan.releases.map((release) => release.origin)).toEqual([
      "faircamp:/A",
      "faircamp:/B",
    ]);
  });

  test("strips the chosen folder name from picked files", () => {
    expect(
      entriesFromFolder([
        file("site/site.eno"),
        file("site/First/a.flac"),
        file("site/.DS_Store"),
        file("site/.faircamp_build/first/flac/a.flac"),
        file("site/.faircamp_cache/x.flac"),
      ]).map((entry) => entry.path)
    ).toEqual(["site.eno", "First/a.flac"]);
  });
});
