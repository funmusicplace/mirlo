import assert from "node:assert";

import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";

import { clearTables, createProfile, createUser } from "../utils";

import { requestApp } from "./utils";

describe("profiles/* route aliases", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  it("serves GET profiles/{id} like artists/{id}", async () => {
    const { user } = await createUser({ email: "artist@test.com" });
    const profile = await createProfile(user.id, { urlSlug: "the-slug" });

    const artistsResponse = await requestApp
      .get(`artists/${profile.urlSlug}`)
      .set("Accept", "application/json");
    const profilesResponse = await requestApp
      .get(`profiles/${profile.urlSlug}`)
      .set("Accept", "application/json");

    assert.equal(profilesResponse.statusCode, 200);
    assert.equal(profilesResponse.body.result.id, profile.id);
    assert.deepEqual(profilesResponse.body, artistsResponse.body);
  });

  it("serves users/{userId}/profiles like users/{userId}/artists", async () => {
    const { user, accessToken } = await createUser({
      email: "artist@test.com",
    });
    const profile = await createProfile(user.id);

    const response = await requestApp
      .get(`users/${user.id}/profiles`)
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 200);
    assert.deepEqual(
      response.body.results.map((p: { id: number }) => p.id),
      [profile.id]
    );
  });

  it("checks ownership on manage/profiles/{artistId}", async () => {
    const { user, accessToken } = await createUser({
      email: "artist@test.com",
    });
    const { accessToken: otherAccessToken } = await createUser({
      email: "other@test.com",
    });
    const profile = await createProfile(user.id);

    const ownerResponse = await requestApp
      .put(`manage/profiles/${profile.id}`)
      .send({ name: "Renamed" })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");
    const otherResponse = await requestApp
      .put(`manage/profiles/${profile.id}`)
      .send({ name: "Hijacked" })
      .set("Cookie", [`jwt=${otherAccessToken}`])
      .set("Accept", "application/json");

    assert.equal(ownerResponse.statusCode, 200);
    assert.equal(ownerResponse.body.result.name, "Renamed");
    assert.equal(otherResponse.statusCode, 404);
  });

  it("marks only the artist-named paths deprecated in the docs", async () => {
    const response = await requestApp
      .get("api-docs")
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 200);
    const { paths } = response.body;
    assert.equal(paths["/artists/{id}"].get.deprecated, true);
    assert.equal(paths["/manage/artists/{artistId}"].put.deprecated, true);
    assert.equal(paths["/profiles/{id}"].get.deprecated, undefined);
    assert.equal(
      paths["/manage/profiles/{artistId}"].put.deprecated,
      undefined
    );
    assert.deepEqual(paths["/artists/{id}"].get.tags, ["Profiles"]);
    assert.deepEqual(paths["/profiles/{id}"].get.tags, ["Profiles"]);
    assert.deepEqual(paths["/manage/artists/{artistId}/merch"].post.tags, [
      "Manage: merch",
    ]);
    assert.deepEqual(paths["/manage/profiles/{artistId}/merch"].post.tags, [
      "Manage: merch",
    ]);
    assert.deepEqual(paths["/profiles/{id}/subscribe"].delete.tags, [
      "Subscriptions",
    ]);
    assert.equal(paths["/manage/profileInvites"], undefined);
    assert.equal(paths["/admin/profiles"], undefined);
  });
});
