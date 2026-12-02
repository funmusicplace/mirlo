import assert from "node:assert";

import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";
import prisma from "@mirlo/prisma";

import {
  createBucketIfNotExists,
  getImagesBucket,
} from "../../../../src/utils/storage";
import {
  clearTables,
  createArtistLabel,
  createProfile,
  createUser,
} from "../../../utils";
import { requestApp } from "../../utils";

describe("manage/artists/{artistId}", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  describe("GET", () => {
    it("should return artist for logged in user if owned", async () => {
      const { user, accessToken } = await createUser({ email: "test@testcom" });
      const profile = await createProfile(user.id);

      const response = await requestApp
        .get(`manage/artists/${profile.id}`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
    });

    it("should say whether the owner can import subscribers", async () => {
      const { user, accessToken } = await createUser({ email: "test@testcom" });
      const profile = await createProfile(user.id);
      const canImport = async () =>
        (
          await requestApp
            .get(`manage/artists/${profile.id}`)
            .set("Cookie", [`jwt=${accessToken}`])
        ).body.result.canImportSubscribers;

      assert.equal(await canImport(), false);
      await prisma.user.update({
        where: { id: user.id },
        data: { trustLevel: 1 },
      });
      assert.equal(await canImport(), true);
    });

    it("should not return label users' emails", async () => {
      const { user, accessToken } = await createUser({ email: "test@testcom" });
      const { user: labelUser } = await createUser({ email: "label@test.com" });
      const profile = await createProfile(user.id);
      await createArtistLabel({
        artistId: profile.id,
        labelUserId: labelUser.id,
        isArtistApproved: true,
        isLabelApproved: true,
      });

      const response = await requestApp
        .get(`manage/artists/${profile.id}`)
        .set("Cookie", [`jwt=${accessToken}`]);

      assert.equal(response.statusCode, 200);
      const [label] = response.body.result.artistLabels;
      assert.equal(label.labelUserId, labelUser.id);
      assert.equal(label.labelUser.email, undefined);
    });

    it("should not return artist for logged in user if not owned", async () => {
      const { user } = await createUser({ email: "test@testcom" });
      const { accessToken: otherAccessToken } = await createUser({
        email: "otheruser@test.com",
      });
      const profile = await createProfile(user.id);
      const response = await requestApp
        .get(`manage/artists/${profile.id}`)
        .set("Cookie", [`jwt=${otherAccessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 404);
    });

    it("should return artist for logged in admin even if not owned", async () => {
      const { user } = await createUser({ email: "test@testcom" });
      const { accessToken: adminAccessToken } = await createUser({
        email: "admin@admin.com",
        isAdmin: true,
      });
      const profile = await createProfile(user.id);

      const response = await requestApp
        .get(`manage/artists/${profile.id}`)
        .set("Cookie", [`jwt=${adminAccessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
    });
  });

  describe("PUT urlSlug", () => {
    it("should reject a urlSlug used by another profile", async () => {
      const { user, accessToken } = await createUser({
        email: "test@test.com",
      });
      const { user: otherUser } = await createUser({
        email: "other@test.com",
      });
      await createProfile(otherUser.id, { urlSlug: "taken" });
      const profile = await createProfile(user.id, { urlSlug: "mine" });

      const response = await requestApp
        .put(`manage/artists/${profile.id}`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({ urlSlug: "Taken" });

      assert.equal(response.statusCode, 400);
      const refreshed = await prisma.profile.findFirst({
        where: { id: profile.id },
      });
      assert.equal(refreshed?.urlSlug, "mine");
    });

    it("should allow saving the profile's own urlSlug", async () => {
      const { user, accessToken } = await createUser({
        email: "test@test.com",
      });
      const profile = await createProfile(user.id, { urlSlug: "mine" });

      const response = await requestApp
        .put(`manage/artists/${profile.id}`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({ urlSlug: "mine", name: "Renamed" });

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.result.name, "Renamed");
    });

    it("should reject changing to a reserved urlSlug", async () => {
      const { user, accessToken } = await createUser({
        email: "test@test.com",
      });
      const profile = await createProfile(user.id, { urlSlug: "mine" });

      const response = await requestApp
        .put(`manage/artists/${profile.id}`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({ urlSlug: "oidc" });

      assert.equal(response.statusCode, 400);
    });

    it("should allow saving a profile that already has a reserved urlSlug", async () => {
      const { user, accessToken } = await createUser({
        email: "test@test.com",
      });
      const profile = await createProfile(user.id, { urlSlug: "search" });

      const response = await requestApp
        .put(`manage/artists/${profile.id}`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({ urlSlug: "search", name: "Renamed" });

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.result.name, "Renamed");
    });
  });

  describe("PUT paymentToUserId", () => {
    it("should set the payment receiver to a mutually approved label", async () => {
      const { user, accessToken } = await createUser({
        email: "test@test.com",
      });
      const { user: labelUser } = await createUser({ email: "label@test.com" });
      const profile = await createProfile(user.id);
      await createArtistLabel({
        artistId: profile.id,
        labelUserId: labelUser.id,
        isArtistApproved: true,
        isLabelApproved: true,
      });

      const response = await requestApp
        .put(`manage/artists/${profile.id}`)
        .send({ paymentToUserId: labelUser.id })
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      const updated = await prisma.profile.findFirstOrThrow({
        where: { id: profile.id },
      });
      assert.equal(updated.paymentToUserId, labelUser.id);
    });

    it("should refuse a label the artist hasn't approved", async () => {
      const { user, accessToken } = await createUser({
        email: "test@test.com",
      });
      const { user: labelUser } = await createUser({ email: "label@test.com" });
      const profile = await createProfile(user.id);
      await createArtistLabel({
        artistId: profile.id,
        labelUserId: labelUser.id,
        isArtistApproved: false,
        isLabelApproved: true,
      });

      const response = await requestApp
        .put(`manage/artists/${profile.id}`)
        .send({ paymentToUserId: labelUser.id })
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 400);
      const updated = await prisma.profile.findFirstOrThrow({
        where: { id: profile.id },
      });
      assert.equal(updated.paymentToUserId, null);
    });

    it("should refuse a user who isn't a label for this artist at all", async () => {
      const { user, accessToken } = await createUser({
        email: "test@test.com",
      });
      const { user: stranger } = await createUser({
        email: "stranger@test.com",
      });
      const profile = await createProfile(user.id);

      const response = await requestApp
        .put(`manage/artists/${profile.id}`)
        .send({ paymentToUserId: stranger.id })
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 400);
    });

    it("should clear the payment receiver when passed null", async () => {
      const { user, accessToken } = await createUser({
        email: "test@test.com",
      });
      const { user: labelUser } = await createUser({ email: "label@test.com" });
      const profile = await createProfile(user.id, {
        paymentToUserId: labelUser.id,
      });

      const response = await requestApp
        .put(`manage/artists/${profile.id}`)
        .send({ paymentToUserId: null })
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      const updated = await prisma.profile.findFirstOrThrow({
        where: { id: profile.id },
      });
      assert.equal(updated.paymentToUserId, null);
    });
  });

  describe("PUT federatedStreaming", () => {
    const optedIn = new Date("2026-01-01T00:00:00.000Z");

    it("should leave the opt-out date alone when saving other fields", async () => {
      const { user, accessToken } = await createUser({
        email: "test@test.com",
      });
      const profile = await createProfile(user.id);
      await prisma.profile.update({
        where: { id: profile.id },
        data: {
          federatedStreaming: true,
          federatedStreamingOptInDate: optedIn,
        },
      });

      const response = await requestApp
        .put(`manage/artists/${profile.id}`)
        .set("Cookie", [`jwt=${accessToken}`])
        .send({ maxFreePlays: 3 });

      assert.equal(response.statusCode, 200);
      const updated = await prisma.profile.findFirstOrThrow({
        where: { id: profile.id },
      });
      assert.equal(updated.federatedStreaming, true);
      assert.equal(updated.federatedStreamingOptOutDate, null);
    });

    it("should set only the opt-out date when turning it off", async () => {
      const { user, accessToken } = await createUser({
        email: "test@test.com",
      });
      const profile = await createProfile(user.id);
      await prisma.profile.update({
        where: { id: profile.id },
        data: {
          federatedStreaming: true,
          federatedStreamingOptInDate: optedIn,
        },
      });

      const response = await requestApp
        .put(`manage/artists/${profile.id}`)
        .set("Cookie", [`jwt=${accessToken}`])
        .send({ federatedStreaming: false });

      assert.equal(response.statusCode, 200);
      const updated = await prisma.profile.findFirstOrThrow({
        where: { id: profile.id },
      });
      assert.equal(updated.federatedStreaming, false);
      assert.deepEqual(updated.federatedStreamingOptInDate, optedIn);
      assert.ok(updated.federatedStreamingOptOutDate! > optedIn);
    });
  });

  describe("DELETE", () => {
    it("should succeed", async () => {
      const { user, accessToken } = await createUser({
        email: "test@testcom",
      });
      const profile = await createProfile(user.id);
      await createBucketIfNotExists(getImagesBucket());

      const response = await requestApp
        .delete(`manage/artists/${profile.id}`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
    });

    it("should let an admin delete an artist they don't own", async () => {
      const { user } = await createUser({ email: "test@testcom" });
      const { accessToken: adminAccessToken } = await createUser({
        email: "admin@admin.com",
        isAdmin: true,
      });
      const profile = await createProfile(user.id);
      await createBucketIfNotExists(getImagesBucket());

      const response = await requestApp
        .delete(`manage/artists/${profile.id}`)
        .set("Cookie", [`jwt=${adminAccessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      const deleted = await prisma.profile.findFirst({
        where: { id: profile.id, deletedAt: { not: null } },
      });
      assert.notEqual(deleted, null);
    });
  });
});
