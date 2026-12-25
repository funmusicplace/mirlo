import assert from "node:assert";

import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";
import Parser from "rss-parser";
import request from "supertest";
import prisma from "@mirlo/prisma";

import {
  clearTables,
  createFundraiser,
  createProfile,
  createTier,
  createTrack,
  createTrackGroup,
} from "../../utils";

const baseURL = `${process.env.API_DOMAIN}/v1/`;

describe("artists", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });
  describe("/", () => {
    it("should GET / with no artists in database", async () => {
      const response = await request(baseURL)
        .get("artists/")
        .set("Accept", "application/json");

      assert(response.body.results.length === 0);
    });

    it("should GET / with 1 artist in the database", async () => {
      const user = await prisma.user.create({
        data: {
          email: "test@test.com",
        },
      });
      const profile = await createProfile(user.id);

      const trackGroup = await createTrackGroup(profile.id);

      await createTrack(trackGroup.id);

      const response = await request(baseURL)
        .get("artists/")
        .set("Accept", "application/json");

      assert.equal(response.body.results.length, 1);
      assert.equal(response.body.results[0].trackGroups[0].cover.url.length, 1);
    });

    it("should GET 0 artists with if artist trackgroup doesn't have a cover", async () => {
      const user = await prisma.user.create({
        data: {
          email: "test@test.com",
        },
      });
      const profile = await createProfile(user.id);

      const trackGroup = await createTrackGroup(profile.id, {
        cover: { create: undefined },
      });

      await createTrack(trackGroup.id);

      const response = await request(baseURL)
        .get("artists/")
        .set("Accept", "application/json");

      assert.equal(response.body.results.length, 0);
    });

    it("filters to artists with a visible paid tier when hasSubscriptions=true", async () => {
      const user = await prisma.user.create({ data: { email: "a@test.com" } });
      const withTier = await createProfile(user.id, { name: "With tier" });
      const freeOnly = await createProfile(user.id, { name: "Free only" });
      const hidden = await createProfile(user.id, { name: "Hidden tier" });
      for (const profile of [withTier, freeOnly, hidden]) {
        await createTrack((await createTrackGroup(profile.id)).id);
      }
      await createTier(withTier.id, { minAmount: 500 });
      await createTier(freeOnly.id, { isDefaultTier: true });
      await createTier(hidden.id, { minAmount: 500, hiddenAt: new Date() });

      const response = await request(baseURL)
        .get("artists?hasSubscriptions=true")
        .set("Accept", "application/json");

      assert.deepEqual(
        response.body.results.map((p: { name: string }) => p.name),
        ["With tier"]
      );
    });

    it("filters to artists with an active public fundraiser when hasFundraiser=true", async () => {
      const user = await prisma.user.create({ data: { email: "a@test.com" } });
      const active = await createProfile(user.id, { name: "Active" });
      const privateOne = await createProfile(user.id, { name: "Private" });
      const none = await createProfile(user.id, { name: "None" });
      for (const profile of [active, privateOne, none]) {
        await createTrack((await createTrackGroup(profile.id)).id);
      }
      await createFundraiser(active.id, { isPublic: true });
      await createFundraiser(privateOne.id, { isPublic: false });

      const response = await request(baseURL)
        .get("artists?hasFundraiser=true")
        .set("Accept", "application/json");

      assert.deepEqual(
        response.body.results.map((p: { name: string }) => p.name),
        ["Active"]
      );
    });
  });
  describe("RSS", () => {
    it("should GET / in RSS format", async () => {
      const user = await prisma.user.create({
        data: {
          email: "test@test.com",
        },
      });
      const profile = await createProfile(user.id);

      const trackGroup = await createTrackGroup(profile.id);

      await createTrack(trackGroup.id);

      const response = await request(baseURL).get("artists?format=rss");

      assert(response.statusCode === 200);
      let parser = new Parser();

      const obj = await parser.parseString(response.text);
      assert.equal(
        obj.feedUrl,
        `${process.env.API_DOMAIN}/v1/artists?format=rss`
      );
      assert.equal(obj.title, "All Mirlo Artists Feed");
      assert.equal(obj.items.length, 1);
      assert.equal(obj.items[0].title, `${profile.name}`);
    });
  });

  describe("Label filtering", () => {
    it("should return all artists (labels and non-labels) when isLabel is not specified", async () => {
      const user1 = await prisma.user.create({
        data: {
          email: "artist@test.com",
        },
      });
      const user2 = await prisma.user.create({
        data: {
          email: "label@test.com",
        },
      });

      // Create a regular artist with a published track group
      const artist = await createProfile(user1.id, {
        name: "Regular Artist",
        type: "ARTIST",
      });
      const trackGroup = await createTrackGroup(artist.id);
      await createTrack(trackGroup.id);

      // Create a label with a published track group
      const label = await createProfile(user2.id, {
        name: "My Label",
        type: "LABEL",
      });
      const labelTrackGroup = await createTrackGroup(label.id);
      await createTrack(labelTrackGroup.id);

      const response = await request(baseURL)
        .get("artists/")
        .set("Accept", "application/json");

      assert.equal(response.body.results.length, 2);
      const names = response.body.results.map((r: any) => r.name).sort();
      assert.deepEqual(names, ["My Label", "Regular Artist"]);
      assert.equal(response.statusCode, 200);
    });

    it("should return only labels when isLabel=true", async () => {
      const user1 = await prisma.user.create({
        data: {
          email: "artist@test.com",
        },
      });
      const user2 = await prisma.user.create({
        data: {
          email: "label@test.com",
          isLabelAccount: true,
        },
      });

      // Create a regular artist with a published track group
      const artist = await createProfile(user1.id, {
        name: "Regular Artist",
        type: "ARTIST",
      });
      const trackGroup = await createTrackGroup(artist.id);
      await createTrack(trackGroup.id);

      // Create a label with a published track group
      const label = await createProfile(user2.id, {
        name: "My Label",
        type: "LABEL",
      });
      const labelTrackGroup = await createTrackGroup(label.id);
      await createTrack(labelTrackGroup.id);

      const response = await request(baseURL)
        .get("artists?isLabel=true")
        .set("Accept", "application/json");

      assert.equal(response.body.results.length, 1);
      assert.equal(response.body.results[0].name, "My Label");
      assert.equal(response.body.results[0].type, "LABEL");
      assert.equal(response.statusCode, 200);
    });

    it("should return non-labels when isLabel=false", async () => {
      const user1 = await prisma.user.create({
        data: {
          email: "artist@test.com",
        },
      });
      const user2 = await prisma.user.create({
        data: {
          email: "label@test.com",
        },
      });

      // Create a regular artist with a published track group
      const artist = await createProfile(user1.id, {
        name: "Regular Artist",
        type: "ARTIST",
      });
      const trackGroup = await createTrackGroup(artist.id);
      await createTrack(trackGroup.id);

      // Create a label with a published track group
      const label = await createProfile(user2.id, {
        name: "My Label",
        type: "LABEL",
      });
      const labelTrackGroup = await createTrackGroup(label.id);
      await createTrack(labelTrackGroup.id);

      const response = await request(baseURL)
        .get("artists?isLabel=false")
        .set("Accept", "application/json");

      assert.equal(response.body.results.length, 1);
      assert.equal(response.body.results[0].name, "Regular Artist");
      assert.equal(response.body.results[0].type, "ARTIST");
      assert.equal(response.statusCode, 200);
    });

    it("should filter out labels when querying with isLabel=true if they have no published track groups", async () => {
      const user1 = await prisma.user.create({
        data: {
          email: "label1@test.com",
          isLabelAccount: true,
        },
      });
      const user2 = await prisma.user.create({
        data: {
          email: "label2@test.com",
          isLabelAccount: true,
        },
      });

      // Create a label with a published track group
      const activeLabel = await createProfile(user1.id, {
        name: "Active Label",
        type: "LABEL",
      });
      const activeTrackGroup = await createTrackGroup(activeLabel.id);
      await createTrack(activeTrackGroup.id);

      // Create a label WITHOUT any published track groups
      await createProfile(user2.id, {
        name: "Empty Label",
        type: "LABEL",
      });

      const response = await request(baseURL)
        .get("artists?isLabel=true")
        .set("Accept", "application/json");

      assert.equal(response.body.results.length, 1);
      assert.equal(response.body.results[0].name, "Active Label");
      assert.equal(response.statusCode, 200);
    });

    it("should not filter out artists without track groups when includeUnpublished=true", async () => {
      const user1 = await prisma.user.create({
        data: {
          email: "artist@test.com",
        },
      });
      const user2 = await prisma.user.create({
        data: {
          email: "artist2@test.com",
        },
      });

      // Create a regular artist WITHOUT published track groups
      await createProfile(user1.id, {
        name: "Artist Without Tracks",
        type: "ARTIST",
      });

      // Create a regular artist WITH published track groups
      const profile2 = await createProfile(user2.id, {
        name: "Artist With Tracks",
        type: "ARTIST",
      });
      const trackGroup2 = await createTrackGroup(profile2.id);
      await createTrack(trackGroup2.id);

      const response = await request(baseURL)
        .get("artists?includeUnpublished=true")
        .set("Accept", "application/json");

      assert.equal(response.body.results.length, 2);
      assert.equal(response.body.total, 2);
      assert.equal(response.statusCode, 200);
    });

    it("should show multiple labels when all have published track groups", async () => {
      const user1 = await prisma.user.create({
        data: {
          email: "label1@test.com",
          isLabelAccount: true,
        },
      });
      const user2 = await prisma.user.create({
        data: {
          email: "label2@test.com",
          isLabelAccount: true,
        },
      });
      const user3 = await prisma.user.create({
        data: {
          email: "label3@test.com",
          isLabelAccount: true,
        },
      });

      // Create multiple labels with published track groups
      const label1 = await createProfile(user1.id, {
        name: "Label One",
        type: "LABEL",
      });
      const tg1 = await createTrackGroup(label1.id);
      await createTrack(tg1.id);

      const label2 = await createProfile(user2.id, {
        name: "Label Two",
        type: "LABEL",
      });
      const tg2 = await createTrackGroup(label2.id);
      await createTrack(tg2.id);

      const label3 = await createProfile(user3.id, {
        name: "Label Three",
        type: "LABEL",
      });
      const tg3 = await createTrackGroup(label3.id);
      await createTrack(tg3.id);

      const response = await request(baseURL)
        .get("artists?isLabel=true")
        .set("Accept", "application/json");

      assert.equal(response.body.results.length, 3);
      assert.equal(response.body.total, 3);
      assert.equal(response.statusCode, 200);
    });

    it("should show a label that has a signed artist with published track groups", async () => {
      const labelUser = await prisma.user.create({
        data: {
          email: "label@test.com",
          isLabelAccount: true,
        },
      });
      const signedArtistUser = await prisma.user.create({
        data: {
          email: "signed-artist@test.com",
        },
      });

      // Create the label (label profile)
      const label = await createProfile(labelUser.id, {
        name: "My Label",
        type: "LABEL",
      });

      // Create a signed artist under the label
      const signedArtist = await createProfile(signedArtistUser.id, {
        name: "Signed Artist",
      });

      // Create the ArtistLabel relationship
      await prisma.artistLabel.create({
        data: {
          artistId: signedArtist.id,
          labelUserId: labelUser.id,
          isLabelApproved: true,
          isArtistApproved: true,
        },
      });

      // Create published track group for the signed artist
      const trackGroup = await createTrackGroup(signedArtist.id);
      await createTrack(trackGroup.id);

      const response = await request(baseURL)
        .get("artists?isLabel=true")
        .set("Accept", "application/json");

      // The label should appear because it has a signed artist with published track groups
      assert.equal(response.body.results.length, 1);
      assert.equal(response.body.results[0].name, "My Label");
      assert.equal(response.body.results[0].type, "LABEL");
      assert.equal(response.statusCode, 200);
    });

    it("excludes labels whose owner has isLabelAccount = false (#1804)", async () => {
      const activeLabelUser = await prisma.user.create({
        data: { email: "active-label@test.com", isLabelAccount: true },
      });
      const turnedOffLabelUser = await prisma.user.create({
        data: { email: "off-label@test.com", isLabelAccount: false },
      });

      const activeLabel = await createProfile(activeLabelUser.id, {
        name: "Active Label",
        type: "LABEL",
      });
      const turnedOffLabel = await createProfile(turnedOffLabelUser.id, {
        name: "Turned-off Label",
        type: "LABEL",
        urlSlug: "turned-off-label",
      });

      // Both labels have published track groups so the
      // "labels need published content" filter isn't what's hiding them.
      const tgA = await createTrackGroup(activeLabel.id);
      await createTrack(tgA.id);
      const tgB = await createTrackGroup(turnedOffLabel.id, {
        urlSlug: "off-album",
      });
      await createTrack(tgB.id);

      const response = await request(baseURL)
        .get("artists?isLabel=true")
        .set("Accept", "application/json");

      assert.equal(response.body.results.length, 1);
      assert.equal(response.body.results[0].name, "Active Label");
      assert.equal(response.statusCode, 200);
    });

    it("should not show a label that only has signed artists without published track groups", async () => {
      const labelUser = await prisma.user.create({
        data: {
          email: "label@test.com",
          isLabelAccount: true,
        },
      });
      const signedArtistUser = await prisma.user.create({
        data: {
          email: "signed-artist@test.com",
        },
      });

      // Create the label
      const label = await createProfile(labelUser.id, {
        name: "Empty Label",
        type: "LABEL",
      });

      // Create a signed artist under the label
      const signedArtist = await createProfile(signedArtistUser.id, {
        name: "Signed Artist",
        type: "ARTIST",
      });

      // Create the ArtistLabel relationship
      await prisma.artistLabel.create({
        data: {
          artistId: signedArtist.id,
          labelUserId: labelUser.id,
          isLabelApproved: true,
          isArtistApproved: true,
        },
      });

      // NO published track groups created for signed artist

      const response = await request(baseURL)
        .get("artists?isLabel=true")
        .set("Accept", "application/json");

      // The label should NOT appear because it has no published content
      assert.equal(response.body.results.length, 0);
      assert.equal(response.statusCode, 200);
    });
  });
});
