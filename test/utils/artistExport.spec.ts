import assert from "node:assert";

import prisma from "@mirlo/prisma";
import { ProfileType } from "@mirlo/prisma/client";
import * as dotenv from "dotenv";
dotenv.config();
import { afterEach, beforeEach, describe, it } from "mocha";
import sinon from "sinon";

import {
  buildCatalogExportFiles,
  buildDirectExportFiles,
} from "../../src/utils/artistExport";
import { ExportEntry } from "../../src/utils/exportFiles";
import { getClient } from "../../src/utils/getClient";
import * as storage from "../../src/utils/storage";
import {
  clearTables,
  createPost,
  createPostImage,
  createProfile,
  createProfileImage,
  createMerch,
  createTier,
  createTrackGroup,
  createUser,
} from "../utils";

const PROFILE_ONLY = { includeProfile: true, includePosts: false };
const POSTS_ONLY = { includeProfile: false, includePosts: true };

const fileNamed = (files: ExportEntry[], name: string) => {
  const file = files.find((candidate) => candidate.name === name);
  assert.ok(file && "data" in file, `${name} should be exported`);
  return String(file.data);
};

const setupProfile = async (data?: { type?: ProfileType }) => {
  const { user } = await createUser({
    email: "artist@artist.com",
    currency: "eur",
  });
  const profile = await createProfile(user.id, {
    name: "Alice",
    urlSlug: "alice",
    type: data?.type,
  });
  await prisma.profile.update({
    where: { id: profile.id },
    data: {
      shortDescription: "Short",
      bio: "Bio",
      location: "Montréal",
      announcementText: "New album soon",
      merchStoreURL: "https://shop.example.com",
      linksJson: [
        {
          url: "https://example.com",
          linkLabel: "Site",
          linkType: "website",
          name: "",
        },
      ],
      properties: {
        colors: { background: "#000000" },
        emails: { support: "private@example.com" },
        titles: { releases: "Records" },
      },
      apPrivateKey: "secret",
      tourDates: {
        create: { date: new Date("2027-01-02"), location: "Lyon" },
      },
    },
  });
  return { user, profile };
};

describe("utils/artistExport", () => {
  beforeEach(async () => {
    await clearTables();
  });

  afterEach(() => {
    sinon.restore();
  });

  it("exports the profile information without private settings", async () => {
    const { profile } = await setupProfile();

    const { profileName, files } = await buildDirectExportFiles(
      profile.id,
      PROFILE_ONLY
    );

    assert.equal(profileName, "Alice");
    const exported = JSON.parse(fileNamed(files, "mirlo.json"));
    assert.equal(exported.formatVersion, 1);
    assert.equal(exported.releases, undefined);
    assert.deepEqual(exported.profile, {
      name: "Alice",
      urlSlug: "alice",
      shortDescription: "Short",
      bio: "Bio",
      location: "Montréal",
      locationTags: [],
      links: [{ url: "https://example.com", label: "Site", type: "website" }],
      colors: { background: "#000000" },
      sectionTitles: { releases: "Records" },
      tileBackgroundImage: false,
      announcementText: "New album soon",
      merchStoreUrl: "https://shop.example.com",
      tourDates: [
        {
          date: "2027-01-02T00:00:00.000Z",
          location: "Lyon",
          ticketsUrl: null,
        },
      ],
      avatar: null,
      background: null,
    });
    const json = fileNamed(files, "mirlo.json");
    assert.doesNotMatch(json, /private@example\.com/);
    assert.doesNotMatch(json, /secret/);
    assert.match(fileNamed(files, "Alice/artist.eno"), /^name: Alice$/m);
  });

  it("skips an image missing from storage instead of failing", async () => {
    const { profile } = await setupProfile();
    await createProfileImage(profile.id, "avatar", {
      url: ["missing-x1500"],
    });

    const { files } = await buildDirectExportFiles(profile.id, PROFILE_ONLY);

    assert.equal(
      JSON.parse(fileNamed(files, "mirlo.json")).profile.avatar,
      null
    );
    assert.doesNotMatch(fileNamed(files, "Alice/artist.eno"), /^image:/m);
  });

  it("uses the background image as the Faircamp theme background", async () => {
    const { profile } = await setupProfile();
    await createProfileImage(profile.id, "avatar", { url: ["a-x1500"] });
    await createProfileImage(profile.id, "background", { url: ["b-x2500"] });
    sinon
      .stub(storage, "getImageVariantBuffer")
      .resolves({ buffer: Buffer.from("image") } as Awaited<
        ReturnType<typeof storage.getImageVariantBuffer>
      >);

    const { files } = await buildDirectExportFiles(profile.id, PROFILE_ONLY);

    const exported = JSON.parse(fileNamed(files, "mirlo.json")).profile;
    assert.equal(exported.avatar, "Alice/avatar.webp");
    assert.equal(exported.background, "background.webp");
    const manifest = fileNamed(files, "Alice/artist.eno");
    assert.match(
      manifest,
      /^theme\.dark:\nbackground_image = \.\.\/background\.webp\nbackground_alpha = 30$/m
    );
    assert.doesNotMatch(manifest, /^image:/m);
  });

  it("leaves the Faircamp theme alone without a background image", async () => {
    const { profile } = await setupProfile();
    await createProfileImage(profile.id, "avatar", { url: ["a-x1500"] });
    sinon
      .stub(storage, "getImageVariantBuffer")
      .resolves({ buffer: Buffer.from("image") } as Awaited<
        ReturnType<typeof storage.getImageVariantBuffer>
      >);

    const { files } = await buildDirectExportFiles(profile.id, PROFILE_ONLY);

    const manifest = fileNamed(files, "Alice/artist.eno");
    assert.doesNotMatch(manifest, /^theme\./m);
    assert.doesNotMatch(manifest, /^image:/m);
  });

  it("keeps release permalinks apart from the artists Faircamp creates", async () => {
    const { profile } = await setupProfile();
    const credited = await createTrackGroup(profile.id, {
      title: "Duo",
      urlSlug: "duo",
    });
    await prisma.trackGroupArtist.create({
      data: { trackGroupId: credited.id, artistName: "Bob", order: 0 },
    });
    const named = await createTrackGroup(profile.id, {
      title: "Bob",
      urlSlug: "bob",
    });

    const files = await buildCatalogExportFiles({
      profileId: profile.id,
      archivedReleases: new Map([
        [credited.id, { folder: "Bob - Duo", hasJpgCover: true }],
        [named.id, { folder: "Alice - Bob", hasJpgCover: true }],
      ]),
      asFaircampSite: true,
      linkPaymentsToInstance: false,
    });

    assert.match(
      fileNamed(files, "Bob - Duo/multitrack.eno"),
      /^artists:\n- Bob$/m
    );
    assert.match(
      fileNamed(files, "Alice - Bob/multitrack.eno"),
      /^permalink: bob-2$/m
    );
  });

  it("doesn't turn temporary slugs into Faircamp permalinks", async () => {
    const { profile } = await setupProfile();
    const titled = await createTrackGroup(profile.id, {
      title: "Late Title",
      urlSlug: "mi-temp-slug-new-album-1",
    });
    const untitled = await createTrackGroup(profile.id, {
      title: "",
      urlSlug: "mi-temp-slug-new-album-2",
    });

    const files = await buildCatalogExportFiles({
      profileId: profile.id,
      archivedReleases: new Map([
        [titled.id, { folder: "Alice - Late Title", hasJpgCover: true }],
        [untitled.id, { folder: "Alice -", hasJpgCover: true }],
      ]),
      asFaircampSite: true,
      linkPaymentsToInstance: false,
    });

    assert.match(
      fileNamed(files, "Alice - Late Title/multitrack.eno"),
      /^permalink: late-title$/m
    );
    assert.match(
      fileNamed(files, "Alice -/multitrack.eno"),
      /^permalink: untitled$/m
    );
  });

  it("leaves the Faircamp artist manifest out for label profiles", async () => {
    const { profile } = await setupProfile({ type: "LABEL" });

    const { files } = await buildDirectExportFiles(profile.id, PROFILE_ONLY);

    assert.ok(files.some((file) => file.name === "mirlo.json"));
    assert.ok(!files.some((file) => file.name.endsWith(".eno")));
  });

  it("writes a Faircamp manifest for every release in the archive", async () => {
    const { profile } = await setupProfile();
    const paid = await createTrackGroup(profile.id, {
      title: "Paid",
      urlSlug: "paid",
      minPrice: 500,
      releaseDate: new Date("2025-01-01"),
    });
    const draft = await createTrackGroup(profile.id, {
      title: "Draft",
      urlSlug: "alice",
      publishedAt: null,
      releaseDate: new Date("2025-02-01"),
    });
    const unlisted = await createTrackGroup(profile.id, {
      title: "Unlisted",
      urlSlug: "unlisted",
      isPublic: false,
      releaseDate: new Date("2025-03-01"),
    });
    await createTrackGroup(profile.id, {
      title: "Not archived",
      urlSlug: "not-archived",
      releaseDate: new Date("2025-04-01"),
    });
    const { applicationUrl } = await getClient();

    const files = await buildCatalogExportFiles({
      profileId: profile.id,
      archivedReleases: new Map([
        [paid.id, { folder: "Alice - Paid", hasJpgCover: true }],
        [draft.id, { folder: "Alice - Draft", hasJpgCover: false }],
        [unlisted.id, { folder: "Alice - Unlisted", hasJpgCover: true }],
      ]),
      asFaircampSite: true,
      linkPaymentsToInstance: true,
    });

    const paidManifest = fileNamed(files, "Alice - Paid/multitrack.eno");
    assert.match(paidManifest, /^price: EUR 5\+$/m);
    assert.match(paidManifest, /^cover: cover\.jpg$/m);
    assert.match(paidManifest, /^released: 2025-01-01$/m);
    assert.ok(
      paidManifest.includes(`(${applicationUrl}/alice/release/paid)`),
      "the payment info links to the release on the instance"
    );
    const draftManifest = fileNamed(files, "Alice - Draft/multitrack.eno");
    assert.match(draftManifest, /^visibility: offline$/m);
    assert.match(draftManifest, /^permalink: alice-2$/m);
    assert.doesNotMatch(draftManifest, /^cover:/m);
    assert.match(
      fileNamed(files, "Alice - Unlisted/multitrack.eno"),
      /^visibility: unlisted$/m
    );
    assert.ok(!files.some((file) => file.name.startsWith("Not archived")));
    assert.match(fileNamed(files, "site.eno"), /^title: Alice$/m);

    const exported = JSON.parse(fileNamed(files, "mirlo.json"));
    assert.deepEqual(
      exported.releases.map(
        (release: { title: string; folder: string | null }) => [
          release.title,
          release.folder,
        ]
      ),
      [
        ["Paid", "Alice - Paid"],
        ["Draft", "Alice - Draft"],
        ["Unlisted", "Alice - Unlisted"],
        ["Not archived", null],
      ]
    );
    assert.deepEqual(exported.releases[0].price, {
      currency: "eur",
      minPrice: 500,
      suggestedPrice: null,
      isPriceFixed: false,
    });
  });

  it("leaves the payment info out when the artist didn't ask for it", async () => {
    const { profile } = await setupProfile();
    const paid = await createTrackGroup(profile.id, {
      urlSlug: "paid",
      minPrice: 500,
    });

    const files = await buildCatalogExportFiles({
      profileId: profile.id,
      archivedReleases: new Map([
        [paid.id, { folder: "Alice - Paid", hasJpgCover: true }],
      ]),
      asFaircampSite: true,
      linkPaymentsToInstance: false,
    });

    const manifest = fileNamed(files, "Alice - Paid/multitrack.eno");
    assert.match(manifest, /^download_access: paycurtain$/m);
    assert.doesNotMatch(manifest, /payment_info/);
  });

  it("turns downloads off for pre-orders and releases that can't be gotten", async () => {
    const { profile } = await setupProfile();
    const preorder = await createTrackGroup(profile.id, {
      urlSlug: "preorder",
      minPrice: 500,
      isPreorder: true,
    });
    const notGettable = await createTrackGroup(profile.id, {
      urlSlug: "not-gettable",
      minPrice: 0,
      isGettable: false,
    });

    const files = await buildCatalogExportFiles({
      profileId: profile.id,
      archivedReleases: new Map([
        [preorder.id, { folder: "Alice - Preorder", hasJpgCover: true }],
        [notGettable.id, { folder: "Alice - Not gettable", hasJpgCover: true }],
      ]),
      asFaircampSite: true,
      linkPaymentsToInstance: true,
    });

    for (const folder of ["Alice - Preorder", "Alice - Not gettable"]) {
      const manifest = fileNamed(files, `${folder}/multitrack.eno`);
      assert.match(manifest, /^download_access: disabled$/m);
      assert.doesNotMatch(manifest, /^price:/m);
      assert.doesNotMatch(manifest, /payment_info/);
    }
  });

  it("exports a release as published only once its date has passed, whatever an admin did", async () => {
    const { profile } = await setupProfile();
    const publishedAt = new Date("2025-01-01");
    const online = await createTrackGroup(profile.id, {
      urlSlug: "online",
      publishedAt,
    });
    const scheduled = await createTrackGroup(profile.id, {
      urlSlug: "scheduled",
      publishedAt: new Date(Date.now() + 86400000),
    });
    const disabled = await createTrackGroup(profile.id, {
      urlSlug: "disabled",
      adminEnabled: false,
    });

    const files = await buildCatalogExportFiles({
      profileId: profile.id,
      archivedReleases: new Map(
        [online, scheduled, disabled].map((release) => [
          release.id,
          { folder: `Alice - ${release.urlSlug}`, hasJpgCover: true },
        ])
      ),
      asFaircampSite: false,
      linkPaymentsToInstance: false,
    });

    const releases = JSON.parse(fileNamed(files, "mirlo.json")).releases;
    const bySlug = (urlSlug: string) =>
      releases.find(
        (release: { urlSlug: string }) => release.urlSlug === urlSlug
      );
    assert.equal(bySlug("online").published, true);
    assert.equal(bySlug("online").publishedAt, publishedAt.toISOString());
    assert.equal(bySlug("online").defaultIsPreview, true);
    assert.equal(bySlug("online").isGettable, true);
    assert.equal(bySlug("scheduled").published, false);
    assert.equal(bySlug("disabled").published, true);
  });

  it("names the audio file of every track as the release zip does", async () => {
    const { profile } = await setupProfile();
    const release = await createTrackGroup(profile.id, {
      urlSlug: "tracks",
      tracks: [
        {
          title: "Second",
          order: 2,
          isPreview: false,
          audio: { create: { uploadState: "SUCCESS" } },
        },
        { title: "No audio", order: 3 },
        {
          title: "First",
          order: 1,
          audio: { create: { uploadState: "SUCCESS" } },
        },
        {
          title: "Bis",
          order: 4,
          audio: { create: { uploadState: "SUCCESS" } },
        },
        {
          title: "bis",
          order: 4,
          audio: { create: { uploadState: "SUCCESS" } },
        },
      ],
    });
    const featured = await prisma.track.findFirstOrThrow({
      where: { trackGroupId: release.id, title: "Second" },
    });
    await prisma.trackArtist.create({
      data: {
        trackId: featured.id,
        artistName: "Bob",
        appearsAs: "FEATURED",
        order: 0,
      },
    });

    const first = await prisma.track.findFirstOrThrow({
      where: { trackGroupId: release.id, title: "First" },
    });
    await prisma.trackArtist.create({
      data: {
        trackId: first.id,
        artistName: "Alice",
        artistId: profile.id,
        appearsAs: "MAIN",
        order: 0,
      },
    });

    const files = await buildCatalogExportFiles({
      profileId: profile.id,
      archivedReleases: new Map([
        [release.id, { folder: "Alice - Tracks", hasJpgCover: true }],
      ]),
      asFaircampSite: false,
      linkPaymentsToInstance: false,
    });

    const [exported] = JSON.parse(fileNamed(files, "mirlo.json")).releases;
    const second = exported.tracks.find(
      (track: { title: string }) => track.title === "Second"
    );
    assert.equal(
      exported.tracks.find(
        (track: { title: string }) => track.title === "First"
      ).artists[0].isProfile,
      true
    );
    assert.deepEqual(second.artists, [
      { name: "Bob", isProfile: false, role: null, appearsAs: "FEATURED" },
    ]);
    assert.deepEqual(
      exported.tracks.map(
        (track: {
          title: string;
          audioFileName: string | null;
          isPreview: boolean;
        }) => [track.title, track.audioFileName, track.isPreview]
      ),
      [
        ["First", "1-First", true],
        ["Second", "2-Alice with Bob - Second", false],
        ["No audio", null, true],
        ["Bis", "4-Bis", true],
        ["bis", "4-bis (2)", true],
      ]
    );
  });

  it("includes only what was asked for", async () => {
    const { profile } = await setupProfile();
    await createPost(profile.id, { title: "News", urlSlug: "news" });

    const profileOnly = await buildDirectExportFiles(profile.id, PROFILE_ONLY);
    const profileJson = JSON.parse(fileNamed(profileOnly.files, "mirlo.json"));
    assert.equal(profileJson.profile.name, "Alice");
    assert.equal(profileJson.posts, undefined);
    assert.ok(
      !profileOnly.files.some((file) => file.name.startsWith("posts/"))
    );

    const postsOnly = await buildDirectExportFiles(profile.id, POSTS_ONLY);
    const postsJson = JSON.parse(fileNamed(postsOnly.files, "mirlo.json"));
    assert.deepEqual(postsJson.profile, { name: "Alice", urlSlug: "alice" });
    assert.equal(postsJson.posts.length, 1);
    assert.ok(!postsOnly.files.some((file) => file.name.startsWith("Alice/")));
  });

  it("exports every post with its images, its page and its access", async () => {
    const { profile } = await setupProfile();
    const post = await createPost(profile.id, {
      title: "News: tour",
      publishedAt: new Date("2025-03-04T10:00:00.000Z"),
      isPublic: false,
      isDraft: false,
    });
    const image = await createPostImage(post, { extension: "png" });
    const tier = await createTier(profile.id, { name: "Friends" });
    await prisma.post.update({
      where: { id: post.id },
      data: {
        content: `<p>Hello</p><img data-image-id="${image.id}" src="https://old.example/${image.id}.png">`,
        minimumSubscriptionTierId: tier.id,
      },
    });
    await createPost(profile.id, { title: "Gone", urlSlug: "gone" }).then(
      (gone) =>
        prisma.post.update({
          where: { id: gone.id },
          data: { deletedAt: new Date() },
        })
    );
    sinon
      .stub(storage, "getStoredImageFileBuffer")
      .resolves({ buffer: Buffer.from("png") } as Awaited<
        ReturnType<typeof storage.getStoredImageFileBuffer>
      >);

    const { files } = await buildDirectExportFiles(profile.id, POSTS_ONLY);

    const folder = "posts/2025-03-04 News! tour";
    const [exported] = JSON.parse(fileNamed(files, "mirlo.json")).posts;
    assert.equal(exported.folder, folder);
    assert.equal(exported.isPublic, false);
    assert.equal(exported.isDraft, false);
    assert.equal(exported.id, post.id);
    assert.deepEqual(exported.minimumSubscriptionTier, {
      name: "Friends",
      isFollowTier: false,
    });
    assert.deepEqual(exported.subscriptionTiers, []);
    assert.ok(exported.content.includes(`src="images/${image.id}.png"`));
    assert.ok(
      files.some((file) => file.name === `${folder}/images/${image.id}.png`)
    );
    const page = fileNamed(files, `${folder}/index.md`);
    assert.ok(page.startsWith('---\ntitle: "News: tour"\n'));
    assert.ok(page.includes('audience: ["Friends"]'));
    assert.ok(page.includes(`![](images/${image.id}.png)`));
    assert.equal(
      JSON.parse(fileNamed(files, "mirlo.json")).posts.length,
      1,
      "deleted posts are left out"
    );
  });

  it("exports every tier of the audience, even a deleted one, and the players of this instance", async () => {
    const { profile } = await setupProfile();
    const release = await createTrackGroup(profile.id, {
      tracks: [
        { title: "One", order: 1 },
        { title: "Two", order: 2 },
      ],
    });
    const track = await prisma.track.findFirstOrThrow({
      where: { trackGroupId: release.id, order: 2 },
    });
    const friends = await createTier(profile.id, { name: "Friends" });
    const gone = await createTier(profile.id, { name: "Gone" });
    const merch = await createMerch(profile.id, { title: "Shirt" });
    const base = (process.env.API_DOMAIN ?? "").replace(/\/+$/, "");
    const post = await createPost(profile.id, {
      title: "Players",
      publishedAt: new Date("2025-07-01T10:00:00.000Z"),
      isPublic: false,
      isDraft: false,
      content:
        `<iframe src="/widget/trackGroup/${release.id}"></iframe>` +
        `<iframe src="${base}/widget/track/${track.id}"></iframe>` +
        `<iframe src="https://other.example/widget/track/${track.id}"></iframe>` +
        `<iframe src="/widget/merch/${merch.id}"></iframe>`,
    });
    await prisma.post.update({
      where: { id: post.id },
      data: {
        minimumSubscriptionTierId: gone.id,
        postSubscriptionTiers: {
          create: [
            { profileSubscriptionTierId: friends.id },
            { profileSubscriptionTierId: gone.id },
          ],
        },
      },
    });
    await prisma.profileSubscriptionTier.update({
      where: { id: gone.id },
      data: { deletedAt: new Date() },
    });

    const { files } = await buildDirectExportFiles(profile.id, POSTS_ONLY);

    const [exported] = JSON.parse(fileNamed(files, "mirlo.json")).posts;
    assert.deepEqual(exported.minimumSubscriptionTier, {
      name: "Gone",
      isFollowTier: false,
    });
    assert.deepEqual(exported.subscriptionTiers, [
      { name: "Friends", isFollowTier: false },
      { name: "Gone", isFollowTier: false },
    ]);
    assert.equal(exported.shouldSendEmail, true);
    assert.deepEqual(exported.players, [
      {
        type: "trackGroup",
        src: `${base}/widget/trackGroup/${release.id}`,
        releaseId: release.id,
      },
      {
        type: "track",
        src: `${base}/widget/track/${track.id}`,
        releaseId: release.id,
        order: 2,
        title: "Two",
      },
    ]);
    assert.ok(
      exported.content.includes(`src="${base}/widget/merch/${merch.id}"`)
    );
    const page = fileNamed(files, "posts/2025-07-01 Players/index.md");
    assert.ok(page.includes('audience: ["Gone","Friends"]'));
  });

  it("exports no tier for a public post", async () => {
    const { profile } = await setupProfile();
    const friends = await createTier(profile.id, { name: "Friends" });
    const post = await createPost(profile.id, {
      title: "Open",
      publishedAt: new Date("2025-07-01T10:00:00.000Z"),
      isPublic: true,
      isDraft: false,
    });
    await prisma.post.update({
      where: { id: post.id },
      data: { minimumSubscriptionTierId: friends.id },
    });

    const { files } = await buildDirectExportFiles(profile.id, POSTS_ONLY);

    const [exported] = JSON.parse(fileNamed(files, "mirlo.json")).posts;
    assert.equal(exported.minimumSubscriptionTier, null);
    assert.deepEqual(exported.subscriptionTiers, []);
  });

  it("exports the featured image once and keeps tables in the page", async () => {
    const { profile } = await setupProfile();
    const post = await createPost(profile.id, {
      title: "Studio",
      publishedAt: new Date("2025-05-01T10:00:00.000Z"),
      isPublic: false,
      isDraft: false,
    });
    const image = await createPostImage(post, { extension: "png" });
    await prisma.post.update({
      where: { id: post.id },
      data: {
        featuredImageId: image.id,
        content: `<p>Hi</p><img data-image-id="${image.id}" src="x"><table><tr><td>a</td></tr></table>`,
      },
    });
    sinon
      .stub(storage, "getStoredImageFileBuffer")
      .resolves({ buffer: Buffer.from("png") } as Awaited<
        ReturnType<typeof storage.getStoredImageFileBuffer>
      >);

    const { files } = await buildDirectExportFiles(profile.id, POSTS_ONLY);

    const folder = "posts/2025-05-01 Studio";
    assert.ok(files.some((file) => file.name === `${folder}/featured.png`));
    assert.ok(!files.some((file) => file.name.startsWith(`${folder}/images/`)));
    const [exported] = JSON.parse(fileNamed(files, "mirlo.json")).posts;
    assert.equal(exported.featuredImage, "featured.png");
    assert.ok(exported.content.includes('src="featured.png"'));
    const page = fileNamed(files, `${folder}/index.md`);
    assert.ok(page.includes('audience: ["followers"]'));
    assert.ok(page.includes("<table>"));
  });

  it("keeps a plain archive free of Faircamp manifests", async () => {
    const { profile } = await setupProfile();
    const release = await createTrackGroup(profile.id, { urlSlug: "one" });

    const files = await buildCatalogExportFiles({
      profileId: profile.id,
      archivedReleases: new Map([
        [release.id, { folder: "Alice - One", hasJpgCover: true }],
      ]),
      asFaircampSite: false,
      linkPaymentsToInstance: false,
    });

    assert.deepEqual(
      files.map((file) => file.name),
      ["mirlo.json"]
    );
    assert.equal(
      JSON.parse(fileNamed(files, "mirlo.json")).releases[0].folder,
      "Alice - One"
    );
  });
});
