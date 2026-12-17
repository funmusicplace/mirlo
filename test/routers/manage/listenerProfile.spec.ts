import assert from "node:assert";

import prisma from "@mirlo/prisma";
import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";

import { getSiteSettings } from "../../../src/utils/settings";
import {
  clearTables,
  createProfile,
  createTrackGroup,
  createUser,
} from "../../utils";
import { requestApp } from "../utils";

describe("manage/listenerProfile", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  it("creates a listener profile with a follow tier", async () => {
    const { user, accessToken } = await createUser({
      email: "listener@test.com",
      name: "Listener",
    });

    const response = await requestApp
      .post("manage/listenerProfile")
      .send({ urlSlug: "My Slug" })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.result.urlSlug, "my-slug");
    assert.equal(response.body.result.name, "Listener");
    const profile = await prisma.profile.findFirstOrThrow({
      where: { userId: user.id },
      include: { subscriptionTiers: true },
    });
    assert.equal(profile.type, "LISTENER");
    assert.equal(profile.subscriptionTiers.length, 1);
    assert.equal(profile.subscriptionTiers[0].isDefaultTier, true);
  });

  it("names the profile after the slug when the user has no name", async () => {
    const { accessToken } = await createUser({ email: "listener@test.com" });

    const response = await requestApp
      .post("manage/listenerProfile")
      .send({ urlSlug: "quiet-one" })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.result.name, "quiet-one");
  });

  it("allows only one listener profile per user", async () => {
    const { accessToken } = await createUser({ email: "listener@test.com" });

    const first = await requestApp
      .post("manage/listenerProfile")
      .send({ urlSlug: "first" })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");
    const second = await requestApp
      .post("manage/listenerProfile")
      .send({ urlSlug: "second" })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(first.statusCode, 200);
    assert.equal(second.statusCode, 400);
  });

  it("creates only one when two requests race", async () => {
    const { user, accessToken } = await createUser({
      email: "listener@test.com",
    });

    const responses = await Promise.all(
      ["first", "second"].map((urlSlug) =>
        requestApp
          .post("manage/listenerProfile")
          .send({ urlSlug })
          .set("Cookie", [`jwt=${accessToken}`])
          .set("Accept", "application/json")
      )
    );

    const profiles = await prisma.profile.findMany({
      where: { userId: user.id, type: "LISTENER" },
    });
    assert.equal(profiles.length, 1);
    const refused = responses.find((r) => r.statusCode !== 200);
    assert.equal(refused?.statusCode, 400);
    assert.equal(refused?.body.error, "You already have a listener profile");
  });

  it("refuses artist content but accepts posts on a listener profile", async () => {
    const { user, accessToken } = await createUser({
      email: "listener@test.com",
    });
    const listener = await createProfile(user.id, {
      urlSlug: "listener",
      type: "LISTENER",
    });
    const artist = await createProfile(user.id, { urlSlug: "artist" });

    const post = (profileId: number, path: string, body: object) =>
      requestApp
        .post(`manage/artists/${profileId}/${path}`)
        .send(body)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");
    const requests: [string, object][] = [
      ["trackGroups", { title: "Album", urlSlug: "album" }],
      ["merch", { title: "Shirt" }],
      ["subscriptionTiers", { name: "Tier", minAmount: 500 }],
      ["fundraisers", {}],
    ];

    for (const [path, body] of requests) {
      const response = await post(listener.id, path, body);
      assert.equal(response.statusCode, 400, path);
      assert.equal(response.body.code, "profile_capability_missing", path);
    }
    const drafts = await requestApp
      .get(`manage/artists/${listener.id}/drafts`)
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");
    assert.equal(drafts.statusCode, 400);

    const listenerPost = await post(listener.id, "posts", {
      title: "Hello",
      content: "Hi",
    });
    assert.equal(listenerPost.statusCode, 200);

    const artistPost = await post(artist.id, "posts", {
      title: "Hello",
      content: "Hi",
    });
    assert.equal(artistPost.statusCode, 200);
    assert.equal(
      await prisma.trackGroup.count({ where: { profileId: listener.id } }),
      0
    );
  });

  it("refuses artist content on a listener profile to admins too", async () => {
    const { user } = await createUser({ email: "listener@test.com" });
    const listener = await createProfile(user.id, {
      urlSlug: "listener",
      type: "LISTENER",
    });
    const { accessToken: adminToken } = await createUser({
      email: "admin@test.com",
      isAdmin: true,
    });

    const response = await requestApp
      .post(`manage/artists/${listener.id}/merch`)
      .send({ title: "Shirt" })
      .set("Cookie", [`jwt=${adminToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 400);
    assert.equal(response.body.code, "profile_capability_missing");
  });

  it("lets a listener post on a closed instance without artist rights", async () => {
    const siteSettings = await getSiteSettings();
    await prisma.settings.update({
      where: { id: siteSettings.id },
      data: { isClosedToPublicArtistSignup: true },
    });
    const { user, accessToken } = await createUser({
      email: "listener@test.com",
      canCreateArtists: false,
    });
    const listener = await createProfile(user.id, {
      urlSlug: "listener",
      type: "LISTENER",
    });
    const artist = await createProfile(user.id, { urlSlug: "artist" });

    const post = (profileId: number) =>
      requestApp
        .post(`manage/artists/${profileId}/posts`)
        .send({ title: "Hello", content: "Hi" })
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

    assert.equal((await post(listener.id)).statusCode, 200);
    assert.equal((await post(artist.id)).statusCode, 403);
  });

  it("blocks listener posts under defcon unless the account is trusted", async () => {
    const siteSettings = await getSiteSettings();
    await prisma.settings.update({
      where: { id: siteSettings.id },
      data: { defconLevel: 2 },
    });

    const postAs = async (
      email: string,
      rights: { canCreateArtists?: boolean; isAdmin?: boolean }
    ) => {
      const { user, accessToken } = await createUser({ email, ...rights });
      const listener = await createProfile(user.id, {
        urlSlug: email.split("@")[0],
        type: "LISTENER",
      });
      return requestApp
        .post(`manage/artists/${listener.id}/posts`)
        .send({ title: "Hello", content: "Hi" })
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");
    };

    const ordinary = await postAs("ordinary@test.com", {
      canCreateArtists: false,
    });
    assert.equal(ordinary.statusCode, 403);
    assert.equal(
      ordinary.body.error,
      "Publishing is temporarily paused on this server."
    );
    assert.equal(
      (await postAs("trusted@test.com", { canCreateArtists: true })).statusCode,
      200
    );
    assert.equal(
      (
        await postAs("admin@test.com", {
          canCreateArtists: false,
          isAdmin: true,
        })
      ).statusCode,
      200
    );
  });

  it("lists the follow tier of a listener profile to its owner", async () => {
    const { accessToken } = await createUser({ email: "listener@test.com" });
    const created = await requestApp
      .post("manage/listenerProfile")
      .send({ urlSlug: "listener" })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    const response = await requestApp
      .get(
        `manage/artists/${created.body.result.id}/subscriptionTiers?includeDefault=true`
      )
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.results.length, 1);
    assert.equal(response.body.results[0].isDefaultTier, true);
    assert.deepEqual(created.body.result.capabilities, ["posts", "yearGrid"]);
  });

  it("doesn't bulk upload onto a listener profile with the same name", async () => {
    const { user, accessToken } = await createUser({
      email: "listener@test.com",
      name: "Listener",
      canCreateArtists: true,
    });
    const listener = await createProfile(user.id, {
      name: "Listener",
      urlSlug: "listener",
      type: "LISTENER",
    });

    const response = await requestApp
      .post("manage/bulkTrackUpload")
      .send({
        artists: [
          {
            name: "Listener",
            trackGroups: [{ title: "Album", tracks: [] }],
          },
        ],
      })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.result.artistsCreated, 1);
    assert.equal(
      await prisma.trackGroup.count({ where: { profileId: listener.id } }),
      0
    );
  });

  it("doesn't move a release onto a listener profile", async () => {
    const { user, accessToken } = await createUser({
      email: "listener@test.com",
    });
    const artist = await createProfile(user.id, { urlSlug: "artist" });
    const listener = await createProfile(user.id, {
      urlSlug: "listener",
      type: "LISTENER",
    });
    const trackGroup = await createTrackGroup(artist.id);

    const response = await requestApp
      .put(`manage/trackGroups/${trackGroup.id}`)
      .send({ moveToArtistId: listener.id })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 400);
    const unmoved = await prisma.trackGroup.findFirstOrThrow({
      where: { id: trackGroup.id },
    });
    assert.equal(unmoved.profileId, artist.id);
  });

  it("rejects a slug another profile uses", async () => {
    const { user: artistUser } = await createUser({ email: "artist@test.com" });
    await createProfile(artistUser.id, { urlSlug: "taken" });
    const { accessToken } = await createUser({ email: "listener@test.com" });

    const response = await requestApp
      .post("manage/listenerProfile")
      .send({ urlSlug: "taken" })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 400);
  });

  it("leaves listener profiles out of GET artists", async () => {
    const { accessToken } = await createUser({ email: "listener@test.com" });
    await requestApp
      .post("manage/listenerProfile")
      .send({ urlSlug: "listener" })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    const response = await requestApp
      .get("artists?includeUnpublished=true")
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.body.results, []);
  });

  it("flags listener profiles in GET manage/artists", async () => {
    const { accessToken } = await createUser({ email: "listener@test.com" });
    await requestApp
      .post("manage/listenerProfile")
      .send({ urlSlug: "listener" })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    const response = await requestApp
      .get("manage/artists")
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.results.length, 1);
    assert.equal(response.body.results[0].type, "LISTENER");
  });
});
