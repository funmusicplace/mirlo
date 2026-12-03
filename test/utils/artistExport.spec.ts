import assert from "node:assert";

import prisma from "@mirlo/prisma";
import * as dotenv from "dotenv";
dotenv.config();
import { afterEach, beforeEach, describe, it } from "mocha";
import sinon from "sinon";

import {
  buildCatalogExportFiles,
  buildProfileExportFiles,
  ExportFile,
} from "../../src/utils/artistExport";
import { getClient } from "../../src/utils/getClient";
import * as storage from "../../src/utils/storage";
import {
  clearTables,
  createProfile,
  createProfileImage,
  createTrackGroup,
  createUser,
} from "../utils";

const fileNamed = (files: ExportFile[], name: string) => {
  const file = files.find((candidate) => candidate.name === name);
  assert.ok(file, `${name} should be exported`);
  return String(file.data);
};

const setupProfile = async (data?: { isLabelProfile?: boolean }) => {
  const { user } = await createUser({
    email: "artist@artist.com",
    currency: "eur",
  });
  const profile = await createProfile(user.id, {
    name: "Alice",
    urlSlug: "alice",
    isLabelProfile: data?.isLabelProfile,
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

    const { profileName, files } = await buildProfileExportFiles(profile.id);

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

    const { files } = await buildProfileExportFiles(profile.id);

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

    const { files } = await buildProfileExportFiles(profile.id);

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

    const { files } = await buildProfileExportFiles(profile.id);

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
    const { profile } = await setupProfile({ isLabelProfile: true });

    const { files } = await buildProfileExportFiles(profile.id);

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
