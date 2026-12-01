import assert from "node:assert";

import prisma from "@mirlo/prisma";
import * as dotenv from "dotenv";
dotenv.config();
import { beforeEach, describe, it } from "mocha";
import sharp from "sharp";

import {
  attachPendingImage,
  markPendingImage,
} from "../../../../src/utils/pendingImage";
import {
  createBucketIfNotExists,
  getImagesBucket,
} from "../../../../src/utils/storage";
import {
  clearTables,
  createProfile,
  createTrack,
  createTrackGroup,
  createUser,
} from "../../../utils";
import { requestApp } from "../../utils";

const setup = async () => {
  const { user, accessToken } = await createUser({ email: "test@testcom" });
  const profile = await createProfile(user.id);
  const trackGroup = await createTrackGroup(profile.id);
  const track = await createTrack(trackGroup.id, { title: "Song" });
  const image = await prisma.image.create({
    data: {
      url: ["track-x600"],
      dimensions: "artwork",
      profileId: profile.id,
    },
  });
  await prisma.track.update({
    where: { id: track.id },
    data: { imageId: image.id },
  });
  await createBucketIfNotExists(getImagesBucket());
  return { accessToken, profile, trackGroup, track, image };
};

const png = () =>
  sharp({
    create: { width: 2, height: 2, channels: 3, background: "#fff" },
  })
    .png()
    .toBuffer();

const findPendingImageId = async (trackId: number) =>
  (
    await prisma.pendingImage.findUnique({
      where: { slot_ownerId: { slot: "TRACK", ownerId: trackId } },
    })
  )?.imageId ?? null;

const findTrackImageId = async (trackId: number) =>
  (await prisma.track.findUniqueOrThrow({ where: { id: trackId } })).imageId;

describe("manage/tracks/{trackId}/image", () => {
  beforeEach(async () => {
    await clearTables();
  });

  describe("PUT", () => {
    it("keeps the old image and marks a new Image owned by the artist as pending", async () => {
      const { accessToken, profile, track, image } = await setup();

      const response = await requestApp
        .put(`manage/tracks/${track.id}/image`)
        .attach("file", await png(), "art.png")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      const { imageId } = response.body.result;
      const created = await prisma.image.findUniqueOrThrow({
        where: { id: imageId },
      });
      assert.equal(created.profileId, profile.id);
      assert.equal(created.dimensions, "artwork");
      assert.equal(await findTrackImageId(track.id), image.id);
      assert.equal(await findPendingImageId(track.id), imageId);
    });

    it("refuses someone else's track", async () => {
      const { track } = await setup();
      const { accessToken } = await createUser({ email: "other@testcom" });

      const response = await requestApp
        .put(`manage/tracks/${track.id}/image`)
        .attach("file", await png(), "art.png")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 400);
      assert.equal(await findPendingImageId(track.id), null);
    });

    it("replaces the old image once the new one is attached", async () => {
      const { profile, track, image } = await setup();
      const next = await prisma.image.create({
        data: { dimensions: "artwork", profileId: profile.id, url: ["n"] },
      });
      await markPendingImage("TRACK", track.id, next.id);

      await attachPendingImage(next.id);

      assert.equal(await findTrackImageId(track.id), next.id);
      assert.equal(await findPendingImageId(track.id), null);
      const old = await prisma.image.findUniqueOrThrow({
        where: { id: image.id },
      });
      assert.notEqual(old.deletedAt, null);
    });
  });

  describe("DELETE", () => {
    it("unlinks and soft-deletes the image and cancels the pending one", async () => {
      const { accessToken, profile, track, image } = await setup();
      const pending = await prisma.image.create({
        data: { dimensions: "artwork", profileId: profile.id },
      });
      await markPendingImage("TRACK", track.id, pending.id);

      const response = await requestApp
        .delete(`manage/tracks/${track.id}/image`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.equal(await findTrackImageId(track.id), null);
      assert.equal(await findPendingImageId(track.id), null);
      const deleted = await prisma.image.findUniqueOrThrow({
        where: { id: image.id },
      });
      assert.notEqual(deleted.deletedAt, null);
    });

    it("deleting the track deletes its image", async () => {
      const { accessToken, track, image } = await setup();

      const response = await requestApp
        .delete(`manage/tracks/${track.id}`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      const deleted = await prisma.image.findUniqueOrThrow({
        where: { id: image.id },
      });
      assert.notEqual(deleted.deletedAt, null);
    });

    it("clears the image of the track left when a release becomes a single", async () => {
      const { accessToken, trackGroup, track, image } = await setup();
      const other = await prisma.track.findFirstOrThrow({
        where: { trackGroupId: trackGroup.id, id: { not: track.id } },
      });

      const response = await requestApp
        .delete(`manage/tracks/${other.id}`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.equal(await findTrackImageId(track.id), null);
      const deleted = await prisma.image.findUniqueOrThrow({
        where: { id: image.id },
      });
      assert.notEqual(deleted.deletedAt, null);
    });

    it("keeps track images while the release has several tracks", async () => {
      const { accessToken, trackGroup, track, image } = await setup();
      const third = await createTrack(trackGroup.id, { title: "Third" });

      await requestApp
        .delete(`manage/tracks/${third.id}`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(await findTrackImageId(track.id), image.id);
    });
  });

  describe("serializing", () => {
    it("returns the track's image with sizes on the release and the track", async () => {
      const { trackGroup, track } = await setup();

      const release = await requestApp
        .get(`trackGroups/${trackGroup.id}`)
        .set("Accept", "application/json");
      const single = await requestApp
        .get(`tracks/${track.id}`)
        .set("Accept", "application/json");

      assert.equal(release.statusCode, 200);
      const withImage = release.body.result.tracks.find(
        (t: { id: number }) => t.id === track.id
      );
      assert.match(withImage.image.sizes["600"], /track-x600/);
      assert.equal(single.statusCode, 200);
      assert.match(single.body.result.image.sizes["600"], /track-x600/);
    });
  });
});
