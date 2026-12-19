import assert from "node:assert";

import prisma from "@mirlo/prisma";
import * as dotenv from "dotenv";
dotenv.config();
import { beforeEach, describe, it } from "mocha";

import {
  clearTables,
  createMerch,
  createProfile,
  createTrack,
  createTrackGroup,
  createUser,
} from "../../utils";
import { requestApp } from "../utils";

const setUp = async () => {
  const { user: artistUser } = await createUser({
    email: "artist@artist.com",
  });
  const profile = await createProfile(artistUser.id);
  const trackGroup = await createTrackGroup(profile.id, { title: "Album" });
  const track = await createTrack(trackGroup.id, { title: "Song" });
  const merch = await createMerch(profile.id, {
    title: "Tote bag",
    isPublic: true,
  });
  const { user, accessToken } = await createUser({ email: "fan@fan.com" });
  return { trackGroup, track, merch, user, accessToken };
};

describe("GET /v1/users/{userId}/wishlist", () => {
  beforeEach(async () => {
    await clearTables();
  });

  it("returns releases, tracks and merch, newest first", async () => {
    const { trackGroup, track, merch, user, accessToken } = await setUp();
    await prisma.userWishlistItem.create({
      data: {
        userId: user.id,
        trackGroupId: trackGroup.id,
        createdAt: new Date("2026-01-01"),
      },
    });
    await prisma.userWishlistItem.create({
      data: {
        userId: user.id,
        trackId: track.id,
        createdAt: new Date("2026-02-01"),
      },
    });
    await prisma.userWishlistItem.create({
      data: {
        userId: user.id,
        merchId: merch.id,
        createdAt: new Date("2026-03-01"),
      },
    });

    const response = await requestApp
      .get(`users/${user.id}/wishlist`)
      .set("Cookie", [`jwt=${accessToken}`]);

    assert.equal(response.statusCode, 200);
    const [merchItem, trackItem, albumItem] = response.body.results;
    assert.equal(response.body.results.length, 3);
    assert.equal(merchItem.merch.title, "Tote bag");
    assert.equal(merchItem.track, null);
    assert.equal(trackItem.track.title, "Song");
    assert.equal(trackItem.track.trackGroup.id, trackGroup.id);
    assert.equal(albumItem.trackGroup.title, "Album");
  });

  it("serializes the artist's currency and track playability", async () => {
    const { trackGroup, track, user, accessToken } = await setUp();
    const owner = await prisma.profile.findFirstOrThrow({
      where: { id: trackGroup.profileId },
    });
    await prisma.user.update({
      where: { id: owner.userId },
      data: { currency: "eur" },
    });
    await prisma.userWishlistItem.createMany({
      data: [
        { userId: user.id, trackGroupId: trackGroup.id },
        { userId: user.id, trackId: track.id },
      ],
    });

    const response = await requestApp
      .get(`users/${user.id}/wishlist`)
      .set("Cookie", [`jwt=${accessToken}`]);

    assert.equal(response.statusCode, 200);
    const albumItem = response.body.results.find(
      (r: { trackGroupId: number | null }) => r.trackGroupId
    );
    const trackItem = response.body.results.find(
      (r: { trackId: number | null }) => r.trackId
    );
    assert.equal(albumItem.trackGroup.currency, "eur");
    assert.equal(trackItem.track.trackGroup.currency, "eur");
    assert.equal(typeof trackItem.track.isPlayable, "boolean");
  });

  it("filters by type", async () => {
    const { trackGroup, merch, user, accessToken } = await setUp();
    await prisma.userWishlistItem.createMany({
      data: [
        { userId: user.id, trackGroupId: trackGroup.id },
        { userId: user.id, merchId: merch.id },
      ],
    });

    const response = await requestApp
      .get(`users/${user.id}/wishlist?type=merch`)
      .set("Cookie", [`jwt=${accessToken}`]);

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.results.length, 1);
    assert.equal(response.body.results[0].merchId, merch.id);
  });

  it("counts single-track releases as tracks", async () => {
    const { trackGroup, merch, user, accessToken } = await setUp();
    const single = await createTrackGroup(trackGroup.profileId, {
      title: "Single",
      tracks: [{ title: "Only" }],
    });
    await prisma.userWishlistItem.createMany({
      data: [
        { userId: user.id, trackGroupId: trackGroup.id },
        { userId: user.id, trackGroupId: single.id },
        { userId: user.id, merchId: merch.id },
      ],
    });

    const response = await requestApp
      .get(`users/${user.id}/wishlist?type=track`)
      .set("Cookie", [`jwt=${accessToken}`]);

    assert.equal(response.statusCode, 200);
    assert.deepEqual(
      response.body.results.map(
        (r: { trackGroupId: number | null }) => r.trackGroupId
      ),
      [single.id]
    );
  });

  it("leaves out releases that are no longer visible", async () => {
    const { trackGroup, user, accessToken } = await setUp();
    await prisma.userWishlistItem.create({
      data: { userId: user.id, trackGroupId: trackGroup.id },
    });
    await prisma.trackGroup.update({
      where: { id: trackGroup.id },
      data: { adminEnabled: false },
    });

    const response = await requestApp
      .get(`users/${user.id}/wishlist`)
      .set("Cookie", [`jwt=${accessToken}`]);

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.results.length, 0);
  });

  it("leaves out items that have since been deleted", async () => {
    const { trackGroup, track, merch, user, accessToken } = await setUp();
    await prisma.userWishlistItem.createMany({
      data: [
        { userId: user.id, trackId: track.id },
        { userId: user.id, merchId: merch.id },
      ],
    });
    await prisma.merch.delete({ where: { id: merch.id } });
    await prisma.trackGroup.delete({ where: { id: trackGroup.id } });

    const response = await requestApp
      .get(`users/${user.id}/wishlist`)
      .set("Cookie", [`jwt=${accessToken}`]);

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.results.length, 0);
  });

  it("doesn't return another user's wishlist", async () => {
    const { merch, user } = await setUp();
    await prisma.userWishlistItem.create({
      data: { userId: user.id, merchId: merch.id },
    });
    const { accessToken: otherToken } = await createUser({
      email: "other@other.com",
    });

    const response = await requestApp
      .get(`users/${user.id}/wishlist`)
      .set("Cookie", [`jwt=${otherToken}`]);

    assert.equal(response.statusCode, 401);
  });

  it("rejects an item that points at more than one thing", async () => {
    const { trackGroup, merch, user } = await setUp();

    await assert.rejects(
      prisma.userWishlistItem.create({
        data: {
          userId: user.id,
          trackGroupId: trackGroup.id,
          merchId: merch.id,
        },
      })
    );
  });
});

describe("POST /v1/tracks/{id}/favorite", () => {
  beforeEach(async () => {
    await clearTables();
  });

  it("adds and removes a track from the wishlist", async () => {
    const { track, user, accessToken } = await setUp();

    const add = await requestApp
      .post(`tracks/${track.id}/favorite`)
      .set("Cookie", [`jwt=${accessToken}`])
      .send({ favorite: true });
    assert.equal(add.statusCode, 200);
    assert.equal(
      await prisma.userWishlistItem.count({
        where: { userId: user.id, trackId: track.id },
      }),
      1
    );

    const remove = await requestApp
      .post(`tracks/${track.id}/favorite`)
      .set("Cookie", [`jwt=${accessToken}`])
      .send({ favorite: false });
    assert.equal(remove.statusCode, 200);
    assert.equal(
      await prisma.userWishlistItem.count({ where: { userId: user.id } }),
      0
    );
  });
});

describe("POST /v1/trackGroups/{id}/wishlist", () => {
  beforeEach(async () => {
    await clearTables();
  });

  it("returns 404 for a draft release", async () => {
    const { trackGroup, user, accessToken } = await setUp();
    await prisma.trackGroup.update({
      where: { id: trackGroup.id },
      data: { publishedAt: null },
    });

    const response = await requestApp
      .post(`trackGroups/${trackGroup.id}/wishlist`)
      .set("Cookie", [`jwt=${accessToken}`])
      .send({ wishlist: true });
    assert.equal(response.statusCode, 404);
    assert.equal(
      await prisma.userWishlistItem.count({ where: { userId: user.id } }),
      0
    );
  });

  it("removes a release that is no longer visible", async () => {
    const { trackGroup, user, accessToken } = await setUp();
    await prisma.userWishlistItem.create({
      data: { userId: user.id, trackGroupId: trackGroup.id },
    });
    await prisma.trackGroup.update({
      where: { id: trackGroup.id },
      data: { adminEnabled: false },
    });

    const response = await requestApp
      .post(`trackGroups/${trackGroup.id}/wishlist`)
      .set("Cookie", [`jwt=${accessToken}`])
      .send({ wishlist: false });
    assert.equal(response.statusCode, 200);
    assert.equal(
      await prisma.userWishlistItem.count({ where: { userId: user.id } }),
      0
    );
  });

  it("requires a wishlist value", async () => {
    const { trackGroup, accessToken } = await setUp();

    const response = await requestApp
      .post(`trackGroups/${trackGroup.id}/wishlist`)
      .set("Cookie", [`jwt=${accessToken}`])
      .send({});
    assert.equal(response.statusCode, 400);
  });
});
