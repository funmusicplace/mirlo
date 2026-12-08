import assert from "node:assert";

import prisma from "@mirlo/prisma";
import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";

import { clearTables, createProfile, createUser } from "../../utils";
import { requestApp } from "../utils";

describe("manage/listenerProfile", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  it("creates a listener profile without a follow tier", async () => {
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
    assert.equal(profile.isListenerProfile, true);
    assert.equal(profile.subscriptionTiers.length, 0);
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

    await Promise.all(
      ["first", "second"].map((urlSlug) =>
        requestApp
          .post("manage/listenerProfile")
          .send({ urlSlug })
          .set("Cookie", [`jwt=${accessToken}`])
          .set("Accept", "application/json")
      )
    );

    const profiles = await prisma.profile.findMany({
      where: { userId: user.id, isListenerProfile: true },
    });
    assert.equal(profiles.length, 1);
  });

  it("refuses artist content on a listener profile", async () => {
    const { user, accessToken } = await createUser({
      email: "listener@test.com",
    });
    const listener = await createProfile(user.id, {
      urlSlug: "listener",
      isListenerProfile: true,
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
      ["posts", { title: "Hello", content: "Hi" }],
      ["fundraisers", {}],
    ];

    for (const [path, body] of requests) {
      const response = await post(listener.id, path, body);
      assert.equal(response.statusCode, 400, path);
      assert.equal(
        response.body.error,
        "Listener profiles can't have artist content",
        path
      );
    }
    const drafts = await requestApp
      .get(`manage/artists/${listener.id}/drafts`)
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");
    assert.equal(drafts.statusCode, 400);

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
    assert.equal(response.body.results[0].isListenerProfile, true);
  });
});
