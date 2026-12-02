import assert from "node:assert";

import * as dotenv from "dotenv";
dotenv.config();
import { beforeEach, describe, it } from "mocha";

import {
  createBucketIfNotExists,
  getAudioBucket,
  uploadZip,
} from "../../../src/utils/storage";
import {
  clearTables,
  currentZipTarget,
  createProfile,
  createTrack,
  createTrackGroup,
  createUser,
  createUserTrackGroupPurchase,
  createUserTrackPurchase,
} from "../../utils";

import prisma from "@mirlo/prisma";

import { randomUUID } from "crypto";

import { requestApp } from "../utils";

import archiver from "archiver";

import { PassThrough } from "node:stream";

describe("tracks/{id}/download", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  describe("GET", () => {
    it("should GET / 404", async () => {
      const response = await requestApp
        .get("tracks/1/download")
        .set("Accept", "application/json");

      assert(response.statusCode === 404);
    });

    it("should GET / 404 when no purchase record found", async () => {
      const { user } = await createUser({
        email: "artist@artist.com",
      });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id);
      const response = await requestApp
        .get(`tracks/${trackGroup.id}/download`)
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 404);
    });

    const generateMockArchive = async () => {
      const pass = new PassThrough();

      await new Promise(async (resolve: (value?: unknown) => void) => {
        const archive = archiver("zip", {
          zlib: { level: 9 },
        });

        archive.on("finish", () => {
          resolve();
        });

        archive.pipe(pass);
        archive.finalize();
      });
      return pass;
    };

    it("should GET / success without logged in user start generating", async () => {
      const { user } = await createUser({
        email: "artist@artist.com",
      });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id);
      const track = await createTrack(trackGroup.id);

      const passthrough = await generateMockArchive();
      await uploadZip(
        await currentZipTarget("track", track.id),
        "flac",
        passthrough
      );

      const { user: purchaser } = await createUser({
        email: "purchaser@artist.com",
      });

      const purchase = await prisma.userTrackPurchase.create({
        data: {
          userId: purchaser.id,
          trackId: track.id,
          singleDownloadToken: randomUUID(),
        },
      });

      const response = await requestApp
        .get(
          `tracks/${track.id}/download?token=${purchase.singleDownloadToken}&email=${purchaser.email}`
        )
        .set("Accept", "application/json");

      assert.equal(response.header["content-type"], "application/zip");
      assert.equal(response.statusCode, 200);
    });

    it("should GET / success with logged in user", async () => {
      const { user } = await createUser({
        email: "artist@artist.com",
      });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id);
      const track = await createTrack(trackGroup.id);
      const passthrough = await generateMockArchive();
      await uploadZip(
        await currentZipTarget("track", track.id),
        "flac",
        passthrough
      );

      const { user: purchaser, accessToken } = await createUser({
        email: "purchaser@artist.com",
      });
      const downloadToken = randomUUID();

      await prisma.userTrackPurchase.create({
        data: {
          userId: purchaser.id,
          trackId: track.id,
          singleDownloadToken: downloadToken,
        },
      });

      const response = await requestApp
        .get(`tracks/${track.id}/download`)
        .set("Accept", "application/json")
        .set("Cookie", [`jwt=${accessToken}`]);

      assert.equal(response.header["content-type"], "application/zip");
      assert.equal(response.statusCode, 200);
    });

    it("should GET / fail if not generated without logged in user start generating", async () => {
      const { user } = await createUser({
        email: "artist@artist.com",
      });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id);
      const track = await createTrack(trackGroup.id);

      await createBucketIfNotExists(getAudioBucket());

      const { user: purchaser } = await createUser({
        email: "purchaser@artist.com",
      });

      const purchase = await prisma.userTrackPurchase.create({
        data: {
          userId: purchaser.id,
          trackId: track.id,
          singleDownloadToken: randomUUID(),
        },
      });

      const response = await requestApp
        .get(
          `tracks/${track.id}/download?token=${purchase.singleDownloadToken}&email=${purchaser.email}`
        )
        .set("Accept", "application/json");

      assert.equal(
        response.header["content-type"],
        "application/json; charset=utf-8"
      );

      assert.equal(response.statusCode, 400);
      assert.equal(response.body.error, "Need to generate track folder first");
    });

    it("should GET / success for isPreview track when user has purchased the album", async () => {
      const { user } = await createUser({ email: "artist@artist.com" });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id, {
        publishedAt: new Date(),
        tracks: [],
      });
      const track = await createTrack(trackGroup.id, { isPreview: true });

      const passthrough = await generateMockArchive();
      await uploadZip(
        await currentZipTarget("track", track.id),
        "flac",
        passthrough
      );

      const { user: purchaser, accessToken } = await createUser({
        email: "purchaser@artist.com",
      });
      await createUserTrackGroupPurchase(purchaser.id, trackGroup.id);

      const response = await requestApp
        .get(`tracks/${track.id}/download`)
        .set("Accept", "application/json")
        .set("Cookie", [`jwt=${accessToken}`]);

      assert.equal(response.statusCode, 200);
      assert.equal(response.header["content-type"], "application/zip");
    });

    it("should GET / success for non-preview track when user has purchased the released album", async () => {
      const { user } = await createUser({ email: "artist@artist.com" });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id, {
        publishedAt: new Date(),
        tracks: [],
      });
      const track = await createTrack(trackGroup.id, { isPreview: false });
      await uploadZip(
        await currentZipTarget("track", track.id),
        "flac",
        await generateMockArchive()
      );

      const { user: purchaser, accessToken } = await createUser({
        email: "purchaser@artist.com",
      });
      await createUserTrackGroupPurchase(purchaser.id, trackGroup.id);

      const response = await requestApp
        .get(`tracks/${track.id}/download`)
        .set("Accept", "application/json")
        .set("Cookie", [`jwt=${accessToken}`]);

      assert.equal(response.statusCode, 200);
      assert.equal(response.header["content-type"], "application/zip");
    });

    it("should not download a pre-order's non-preview track for an album buyer until release", async () => {
      const { user } = await createUser({ email: "artist@artist.com" });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id, {
        isPreorder: true,
        tracks: [],
      });
      const track = await createTrack(trackGroup.id, { isPreview: false });
      await uploadZip(
        await currentZipTarget("track", track.id),
        "flac",
        await generateMockArchive()
      );

      const { user: purchaser, accessToken } = await createUser({
        email: "purchaser@artist.com",
      });
      await createUserTrackGroupPurchase(purchaser.id, trackGroup.id);

      const response = await requestApp
        .get(`tracks/${track.id}/download`)
        .set("Accept", "application/json")
        .set("Cookie", [`jwt=${accessToken}`]);

      assert.equal(response.statusCode, 403);
    });

    it("should GET / fail if not generated with logged in user", async () => {
      const { user } = await createUser({
        email: "artist@artist.com",
      });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id, {
        publishedAt: new Date(),
      });
      const track = await createTrack(trackGroup.id);

      const { user: purchaser, accessToken } = await createUser({
        email: "purchaser@artist.com",
      });
      const downloadToken = randomUUID();

      const purchase = await prisma.userTrackPurchase.create({
        data: {
          userId: purchaser.id,
          trackId: track.id,
          singleDownloadToken: downloadToken,
        },
      });

      const response = await requestApp
        .get(`tracks/${track.id}/download`)
        .set("Accept", "application/json")
        .set("Cookie", [`jwt=${accessToken}`]);

      assert.equal(
        response.header["content-type"],
        "application/json; charset=utf-8"
      );
      assert.equal(response.statusCode, 400);
      assert.equal(response.body.error, "Need to generate track folder first");
    });

    it("should not download a pre-order track bought on its own until release", async () => {
      const { user } = await createUser({ email: "artist@artist.com" });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id, {
        isPreorder: true,
        tracks: [],
      });
      const track = await createTrack(trackGroup.id, { isPreview: false });
      await uploadZip(
        await currentZipTarget("track", track.id),
        "flac",
        await generateMockArchive()
      );

      const { user: purchaser, accessToken } = await createUser({
        email: "purchaser@artist.com",
      });
      await createUserTrackPurchase(purchaser.id, track.id);

      const response = await requestApp
        .get(`tracks/${track.id}/download`)
        .set("Accept", "application/json")
        .set("Cookie", [`jwt=${accessToken}`]);

      assert.equal(response.statusCode, 403);
    });

    it("should download a pre-order's preview track", async () => {
      const { user } = await createUser({ email: "artist@artist.com" });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id, {
        isPreorder: true,
        tracks: [],
      });
      const track = await createTrack(trackGroup.id, { isPreview: true });
      await uploadZip(
        await currentZipTarget("track", track.id),
        "flac",
        await generateMockArchive()
      );

      const { user: purchaser, accessToken } = await createUser({
        email: "purchaser@artist.com",
      });
      await createUserTrackGroupPurchase(purchaser.id, trackGroup.id);

      const response = await requestApp
        .get(`tracks/${track.id}/download`)
        .set("Accept", "application/json")
        .set("Cookie", [`jwt=${accessToken}`]);

      assert.equal(response.statusCode, 200);
    });
  });
});
