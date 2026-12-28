import assert from "node:assert";

import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";

import {
  clearTables,
  createFundraiser,
  createProfile,
  createTier,
  createTrack,
  createTrackGroup,
  createUser,
  createUserTrackGroupPurchase,
  createUserTrackPurchase,
} from "../../utils";

import prisma from "@mirlo/prisma";

import { requestApp } from "../utils";

describe("trackGroups/{id}", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  describe("/", () => {
    it("reports one-off payments from the release's payee and recurring ones from the profile's", async () => {
      const { user } = await createUser({
        email: "rob@test.com",
        stripeAccountId: "acct_rob",
        canReceivePayments: true,
      });
      const { user: label } = await createUser({ email: "label@test.com" });
      const rob = await createProfile(user.id, { urlSlug: "rob" });
      const trackGroup = await createTrackGroup(rob.id, {
        urlSlug: "nuit",
        paymentToUserId: label.id,
      });

      const response = await requestApp
        .get(`trackGroups/${trackGroup.id}`)
        .set("Accept", "application/json");

      assert.deepEqual(response.body.result.payments, {
        oneOff: false,
        recurring: true,
      });
      assert.doesNotMatch(JSON.stringify(response.body), /acct_/);
    });

    it("returns the resolved release artists and each track's artists", async () => {
      const { user } = await createUser({ email: "rob@test.com" });
      const rob = await createProfile(user.id, { name: "Rob", urlSlug: "rob" });
      const trackGroup = await createTrackGroup(rob.id, {
        title: "Nuit",
        urlSlug: "nuit",
      });
      await prisma.trackGroupArtist.createMany({
        data: [
          { trackGroupId: trackGroup.id, artistName: "Moon", order: 1 },
          {
            trackGroupId: trackGroup.id,
            artistName: "Rob",
            profileId: rob.id,
            order: 0,
          },
        ],
      });
      const plain = await createTrack(trackGroup.id, { order: 1 });
      const own = await createTrack(trackGroup.id, { order: 2 });
      await prisma.trackArtist.createMany({
        data: [
          { trackId: plain.id, artistName: "moon", appearsAs: "FEATURED" },
          { trackId: own.id, artistName: "Bea", appearsAs: "MAIN", order: 0 },
          {
            trackId: own.id,
            artistName: "Alice",
            appearsAs: "FEATURED",
            order: 1,
          },
          {
            trackId: own.id,
            artistName: "Sam",
            appearsAs: "CREDITS_ONLY",
            order: 2,
          },
        ],
      });

      const response = await requestApp
        .get(`trackGroups/${trackGroup.id}`)
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      const result = response.body.result;
      assert.equal(result.releaseArtistsSource, "credited");
      assert.deepEqual(
        result.releaseArtists.map((a: { name: string; urlSlug: string }) => [
          a.name,
          a.urlSlug,
        ]),
        [
          ["Rob", "rob"],
          ["Moon", "rob"],
        ]
      );
      const byId = (id: number) =>
        result.tracks.find((t: { id: number }) => t.id === id);
      assert.equal(byId(plain.id).mainArtistsSource, "release");
      assert.deepEqual(byId(plain.id).featuredArtists, []);
      assert.equal(byId(own.id).mainArtistsSource, "track");
      assert.deepEqual(
        byId(own.id).mainArtists.map((a: { name: string }) => a.name),
        ["Bea"]
      );
      assert.deepEqual(
        byId(own.id).featuredArtists.map((a: { name: string }) => a.name),
        ["Alice"]
      );
    });

    it("falls back to the owner profile when the release credits nobody", async () => {
      const { user } = await createUser({ email: "rob@test.com" });
      const rob = await createProfile(user.id, { name: "Rob", urlSlug: "rob" });
      const trackGroup = await createTrackGroup(rob.id, { urlSlug: "nuit" });

      const response = await requestApp
        .get(`trackGroups/${trackGroup.id}`)
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.result.releaseArtistsSource, "owner");
      assert.deepEqual(
        response.body.result.releaseArtists.map(
          (a: { name: string }) => a.name
        ),
        ["Rob"]
      );
    });

    it("should GET / 404", async () => {
      const response = await requestApp
        .get("trackGroups/1")
        .set("Accept", "application/json");
      assert.equal(response.statusCode, 404);
    });

    it("should point a subscriber exclusive release to the profile whose tier includes it", async () => {
      const { user: artistUser } = await createUser({
        email: "artist@test.com",
      });
      const artist = await createProfile(artistUser.id, {
        name: "Roster Artist",
        urlSlug: "roster-artist",
      });
      const { user: labelUser } = await createUser({
        email: "label@test.com",
      });
      const label = await createProfile(labelUser.id, {
        name: "The Label",
        urlSlug: "the-label",
        type: "LABEL",
      });
      const trackGroup = await createTrackGroup(artist.id, {
        title: "Label exclusive",
        urlSlug: "label-exclusive",
        isGettable: false,
      });
      const labelTier = await createTier(label.id, { minAmount: 500 });
      await prisma.subscriptionTierRelease.create({
        data: { tierId: labelTier.id, trackGroupId: trackGroup.id },
      });

      const viaLabel = await requestApp
        .get(`trackGroups/${trackGroup.id}`)
        .set("Accept", "application/json");

      assert.equal(viaLabel.status, 200);
      assert.equal(viaLabel.body.result.isSubscriberExclusive, true);
      assert.equal(
        viaLabel.body.result.subscriptionArtist.urlSlug,
        "the-label"
      );

      const ownTier = await createTier(artist.id, { minAmount: 300 });
      await prisma.subscriptionTierRelease.create({
        data: { tierId: ownTier.id, trackGroupId: trackGroup.id },
      });

      const viaOwn = await requestApp
        .get(`trackGroups/${trackGroup.id}`)
        .set("Accept", "application/json");

      assert.equal(
        viaOwn.body.result.subscriptionArtist.urlSlug,
        "roster-artist"
      );

      await prisma.profileSubscriptionTier.delete({
        where: { id: ownTier.id },
      });
      await prisma.profileSubscriptionTier.delete({
        where: { id: labelTier.id },
      });

      const orphaned = await requestApp
        .get(`trackGroups/${trackGroup.id}`)
        .set("Accept", "application/json");

      assert.equal(orphaned.body.result.isIncludedInSubscription, false);
      assert.equal(orphaned.body.result.isSubscriberExclusive, false);
      assert.equal(orphaned.body.result.subscriptionArtist, undefined);
    });

    it("should GET / 404 when the artist is disabled", async () => {
      const { user } = await createUser({ email: "artist@artist.com" });
      const profile = await createProfile(user.id, { enabled: false });
      const trackGroup = await createTrackGroup(profile.id);

      const response = await requestApp
        .get(`trackGroups/${trackGroup.id}`)
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 404);
    });

    it("should GET / 200 for an admin when the artist is disabled", async () => {
      const { user } = await createUser({ email: "artist@artist.com" });
      const profile = await createProfile(user.id, { enabled: false });
      const trackGroup = await createTrackGroup(profile.id);
      const { accessToken } = await createUser({
        email: "admin@admin.com",
        isAdmin: true,
      });

      const response = await requestApp
        .get(`trackGroups/${trackGroup.id}`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.result.id, trackGroup.id);
    });

    it("should GET / 404 when the trackGroup is disabled by an admin", async () => {
      const { user } = await createUser({ email: "artist@artist.com" });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id);
      await prisma.trackGroup.update({
        where: { id: trackGroup.id },
        data: { adminEnabled: false },
      });

      const response = await requestApp
        .get(`trackGroups/${trackGroup.id}`)
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 404);
    });

    it("should GET / 200 for an admin when the trackGroup is disabled by an admin", async () => {
      const { user } = await createUser({ email: "artist@artist.com" });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id);
      await prisma.trackGroup.update({
        where: { id: trackGroup.id },
        data: { adminEnabled: false },
      });
      const { accessToken } = await createUser({
        email: "admin@admin.com",
        isAdmin: true,
      });

      const response = await requestApp
        .get(`trackGroups/${trackGroup.id}`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.result.id, trackGroup.id);
    });

    it("should GET / 404 for the hidden drafts album, even for its owner", async () => {
      const { user, accessToken } = await createUser({
        email: "artist-drafts@artist.com",
      });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id, {
        urlSlug: "hidden-draft-album",
      });
      await prisma.trackGroup.update({
        where: { id: trackGroup.id },
        data: { isHiddenTrackGroupForSongDrafts: true },
      });

      const loggedOut = await requestApp
        .get(`trackGroups/hidden-draft-album?artistId=${profile.urlSlug}`)
        .set("Accept", "application/json");
      assert.equal(loggedOut.statusCode, 404);

      const asOwner = await requestApp
        .get(`trackGroups/${trackGroup.id}`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");
      assert.equal(asOwner.statusCode, 404);
    });

    it("should GET / 200 for an private but published trackGroup (URL access)", async () => {
      const { user } = await createUser({
        email: "artist-private-url@artist.com",
      });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id, {
        isPublic: false,
      });

      const response = await requestApp
        .get(`trackGroups/${trackGroup.urlSlug}?artistId=${profile.urlSlug}`)
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.result.id, trackGroup.id);
      assert.equal(response.body.result.isPublic, false);
    });

    it("should raise the fundraiser's minimum pledge to Stripe's minimum charge", async () => {
      const { user } = await createUser({
        email: "artist-pledge-min@artist.com",
        currency: "gbp",
      });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id);
      await createFundraiser(profile.id, {
        trackGroupId: trackGroup.id,
        isAllOrNothing: true,
        minPledge: 10,
      });

      const response = await requestApp
        .get(`trackGroups/${trackGroup.id}`)
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.result.fundraiser.minPledge, 30);
    });

    it("should GET / 200 with isPlayable false when user hasn't purchased", async () => {
      const { user } = await createUser({
        email: "artist@artist.com",
      });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id, {
        tracks: [
          {
            title: "Track 1",
            isPreview: false,
            audio: { create: { uploadState: "SUCCESS" } },
          },
        ],
      });

      const { accessToken } = await createUser({
        email: "purchaser@artist.com",
      });

      const response = await requestApp
        .get(`trackGroups/${trackGroup.urlSlug}?artistId=${profile.urlSlug}`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.result.tracks.length, 1);
      assert.equal(response.body.result.tracks[0].isPlayable, false);
    });

    it("should GET / 200 with isPlayable true when user purchased trackGroup", async () => {
      const { user } = await createUser({
        email: "artist@artist.com",
      });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id);

      const { user: purchaser, accessToken } = await createUser({
        email: "purchaser@artist.com",
      });

      await createUserTrackGroupPurchase(purchaser.id, trackGroup.id);

      const response = await requestApp
        .get(`trackGroups/${trackGroup.urlSlug}?artistId=${profile.urlSlug}`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.result.tracks.length, 1);
      assert.equal(response.body.result.tracks[0].isPlayable, true);
    });

    it("should GET / 200 with isPlayable true on a non-preview track when user purchased trackGroup", async () => {
      const { user } = await createUser({
        email: "artist@artist.com",
      });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id, {
        tracks: [
          {
            title: "must own",
            isPreview: false,
            audio: { create: { uploadState: "SUCCESS" } },
          },
        ],
      });

      const { user: purchaser, accessToken } = await createUser({
        email: "purchaser@artist.com",
      });

      await createUserTrackGroupPurchase(purchaser.id, trackGroup.id);

      const response = await requestApp
        .get(`trackGroups/${trackGroup.urlSlug}?artistId=${profile.urlSlug}`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.result.tracks[0].isPlayable, true);
    });

    it("should GET / 200 with isPlayable true on a non-preview track for the artist owner", async () => {
      const { user, accessToken } = await createUser({
        email: "artist@artist.com",
      });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id, {
        tracks: [
          {
            title: "must own",
            isPreview: false,
            audio: { create: { uploadState: "SUCCESS" } },
          },
        ],
      });

      const response = await requestApp
        .get(`trackGroups/${trackGroup.urlSlug}?artistId=${profile.urlSlug}`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.result.tracks[0].isPlayable, true);
    });

    it("should GET / 200 with isPlayable false for a buyer while a pre-order runs past its release date", async () => {
      const { user } = await createUser({
        email: "artist@artist.com",
      });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id, {
        isPreorder: true,
        releaseDate: new Date(Date.now() - 24 * 60 * 60 * 1000),
        tracks: [
          {
            title: "must own",
            isPreview: false,
            audio: { create: { uploadState: "SUCCESS" } },
          },
        ],
      });

      const { user: purchaser, accessToken } = await createUser({
        email: "purchaser@artist.com",
      });

      await createUserTrackGroupPurchase(purchaser.id, trackGroup.id);

      const response = await requestApp
        .get(`trackGroups/${trackGroup.urlSlug}?artistId=${profile.urlSlug}`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.result.tracks[0].isPlayable, false);
    });

    it("should GET / 200 with isPlayable false on a non-preview track of a pre-order without a release date, even for a buyer", async () => {
      const { user } = await createUser({
        email: "artist@artist.com",
      });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id, {
        isPreorder: true,
        releaseDate: null,
        tracks: [
          {
            title: "must own",
            isPreview: false,
            audio: { create: { uploadState: "SUCCESS" } },
          },
        ],
      });

      const { user: purchaser, accessToken } = await createUser({
        email: "purchaser@artist.com",
      });

      await createUserTrackGroupPurchase(purchaser.id, trackGroup.id);

      const response = await requestApp
        .get(`trackGroups/${trackGroup.urlSlug}?artistId=${profile.urlSlug}`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.result.tracks[0].isPlayable, false);
    });

    it("should GET / 200 with isPlayable true for a buyer with a future release date when it is not a pre-order", async () => {
      const { user } = await createUser({
        email: "artist@artist.com",
      });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id, {
        releaseDate: new Date(Date.now() + 24 * 60 * 60 * 1000),
        tracks: [
          {
            title: "must own",
            isPreview: false,
            audio: { create: { uploadState: "SUCCESS" } },
          },
        ],
      });

      const { user: purchaser, accessToken } = await createUser({
        email: "purchaser@artist.com",
      });

      await createUserTrackGroupPurchase(purchaser.id, trackGroup.id);

      const response = await requestApp
        .get(`trackGroups/${trackGroup.urlSlug}?artistId=${profile.urlSlug}`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.result.tracks[0].isPlayable, true);
    });

    it("should GET / 200 with isPlayable true on a pre-order's non-preview track for an admin", async () => {
      const { user } = await createUser({
        email: "artist@artist.com",
      });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id, {
        isPreorder: true,
        tracks: [
          {
            title: "must own",
            isPreview: false,
            audio: { create: { uploadState: "SUCCESS" } },
          },
        ],
      });

      const { accessToken } = await createUser({
        email: "admin@artist.com",
        isAdmin: true,
      });

      const response = await requestApp
        .get(`trackGroups/${trackGroup.urlSlug}?artistId=${profile.urlSlug}`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.result.tracks[0].isPlayable, true);
    });

    it("should GET / 200 with isPlayable true when user purchased individual track", async () => {
      const { user } = await createUser({
        email: "artist@artist.com",
      });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id);

      const tracks = await prisma.track.findMany({
        where: { trackGroupId: trackGroup.id },
      });

      const { user: purchaser, accessToken } = await createUser({
        email: "purchaser@artist.com",
      });

      await createUserTrackPurchase(purchaser.id, tracks[0].id);

      const response = await requestApp
        .get(`trackGroups/${trackGroup.urlSlug}?artistId=${profile.urlSlug}`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.result.tracks.length, 1);
      assert.equal(response.body.result.tracks[0].isPlayable, true);
    });

    it("should GET / 200 with mixed isPlayable when user purchased only some tracks", async () => {
      const { user } = await createUser({
        email: "artist@artist.com",
      });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id, {
        tracks: [
          {
            title: "Track 1",
            isPreview: true,
            order: 1,
            audio: { create: { uploadState: "SUCCESS" } },
          },
          {
            title: "Track 2",
            isPreview: false,
            order: 2,
            audio: { create: { uploadState: "SUCCESS" } },
          },
        ],
      });

      const previewTrack = await prisma.track.findFirstOrThrow({
        where: { trackGroupId: trackGroup.id, title: "Track 1" },
      });

      const { user: purchaser, accessToken } = await createUser({
        email: "purchaser@artist.com",
      });

      await createUserTrackPurchase(purchaser.id, previewTrack.id);

      const response = await requestApp
        .get(`trackGroups/${trackGroup.urlSlug}?artistId=${profile.urlSlug}`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.result.tracks.length, 2);
      assert.equal(response.body.result.tracks[0].title, "Track 1");
      assert.equal(response.body.result.tracks[0].isPlayable, true);
      assert.equal(response.body.result.tracks[1].title, "Track 2");
      assert.equal(response.body.result.tracks[1].isPlayable, false);
    });
  });

  describe("/wishlist", () => {
    it("should POST / 200 should create a wishlist item for a trackgroup", async () => {
      const { user, accessToken } = await createUser({
        email: "artist@artist.com",
      });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id);

      const response = await requestApp
        .post(`trackGroups/${trackGroup.id}/wishlist`)
        .send({ wishlist: true })
        .set("Accept", "application/json")
        .set("Cookie", [`jwt=${accessToken}`]);

      assert.equal(response.status, 200);

      const exists = await prisma.userWishlistItem.findFirst({
        where: {
          userId: user.id,
          trackGroupId: trackGroup.id,
        },
      });

      assert.notEqual(exists, null);
    });

    it("should POST / 200 should delete a wishlist item for a trackgroup", async () => {
      const { user, accessToken } = await createUser({
        email: "artist@artist.com",
      });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id);

      const response = await requestApp
        .post(`trackGroups/${trackGroup.id}/wishlist`)
        .send({ wishlist: false })
        .set("Accept", "application/json")
        .set("Cookie", [`jwt=${accessToken}`]);

      assert.equal(response.status, 200);

      const exists = await prisma.userWishlistItem.findFirst({
        where: {
          userId: user.id,
          trackGroupId: trackGroup.id,
        },
      });

      assert.equal(exists, null);
    });

    it("should POST / 404 if no trackgroup", async () => {
      const { accessToken } = await createUser({
        email: "artist@artist.com",
      });

      const response = await requestApp
        .post(`trackGroups/1/wishlist`)
        .send({ wishlist: true })
        .set("Accept", "application/json")
        .set("Cookie", [`jwt=${accessToken}`]);

      assert.equal(response.status, 404);
    });
  });

  describe("/emailDownload", () => {
    it("should POST / 404", async () => {
      const response = await requestApp
        .post("trackGroups/1/emailDownload")
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 404);
    });

    it("should GET / 400 when trackGroup can't be free", async () => {
      const { user } = await createUser({
        email: "artist@artist.com",
      });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id, {
        minPrice: 10,
      });
      const { accessToken } = await createUser({
        email: "purchaser@artist.com",
      });
      const response = await requestApp
        .post(`trackGroups/${trackGroup.id}/emailDownload`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(
        response.body.error,
        "This trackGroup can't be gotten for free"
      );
      assert.equal(response.statusCode, 400);
    });

    it("should GET / 200 when trackGroup is free", async () => {
      const { user } = await createUser({
        email: "artist@artist.com",
      });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id, {
        minPrice: 0,
      });
      const { accessToken } = await createUser({
        email: "purchaser@artist.com",
      });
      const response = await requestApp
        .post(`trackGroups/${trackGroup.id}/emailDownload`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.body.message, "success");
      assert.equal(response.statusCode, 200);
    });
  });
});
