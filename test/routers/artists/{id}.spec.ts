import assert from "node:assert";

import prisma from "@mirlo/prisma";
import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";

import {
  clearTables,
  createProfile,
  createSubscription,
  createTier,
  createTrackGroup,
  createUser,
  createUserTrackGroupPurchase,
} from "../../utils";
import { requestApp } from "../utils";

describe("artists", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  describe("/{id}", () => {
    it("should GET /{id} with artist slug", async () => {
      const profileSlug = "test-artist";
      const user = await prisma.user.create({
        data: {
          email: "test@test.com",
        },
      });
      const profile = await createProfile(user.id, {
        urlSlug: profileSlug,
      });
      const response = await requestApp
        .get(`artists/${profileSlug}`)
        .set("Accept", "application/json");

      assert.equal(response.body.result.id, profile.id);
    });

    it("should report payments from the payee's account, not the owner's", async () => {
      const { user: owner } = await createUser({
        email: "owner@test.com",
        stripeAccountId: "acct_owner",
        canReceivePayments: false,
      });
      const { user: label } = await createUser({
        email: "label@test.com",
        stripeAccountId: "acct_label",
        canReceivePayments: true,
      });
      await createProfile(owner.id, {
        urlSlug: "label-paid",
        paymentToUserId: label.id,
      });

      const response = await requestApp
        .get("artists/label-paid")
        .set("Accept", "application/json");

      assert.deepEqual(response.body.result.payments, {
        oneOff: true,
        recurring: true,
      });
      assert.doesNotMatch(JSON.stringify(response.body), /acct_/);
    });

    it("should report no payments when the payee can't receive them", async () => {
      const { user: owner } = await createUser({
        email: "owner@test.com",
        stripeAccountId: "acct_owner",
        canReceivePayments: true,
      });
      const { user: label } = await createUser({ email: "label@test.com" });
      await createProfile(owner.id, {
        urlSlug: "label-paid",
        paymentToUserId: label.id,
      });

      const response = await requestApp
        .get("artists/label-paid")
        .set("Accept", "application/json");

      assert.deepEqual(response.body.result.payments, {
        oneOff: false,
        recurring: false,
      });
    });

    it("should GET /{id} 404 when the artist is disabled", async () => {
      const { user } = await createUser({ email: "artist@artist.com" });
      const profile = await createProfile(user.id, { enabled: false });

      const response = await requestApp
        .get(`artists/${profile.id}`)
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 404);
    });

    it("should GET /{id} 200 for an admin when the artist is disabled", async () => {
      const { user } = await createUser({ email: "artist@artist.com" });
      const profile = await createProfile(user.id, { enabled: false });
      const { accessToken } = await createUser({
        email: "admin@admin.com",
        isAdmin: true,
      });

      const response = await requestApp
        .get(`artists/${profile.id}`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.result.id, profile.id);
    });

    it("should GET /{id} with wrong artist slug", async () => {
      const profileSlug = "test-artist";
      const user = await prisma.user.create({
        data: {
          email: "test@test.com",
        },
      });
      await createProfile(user.id, {
        urlSlug: "other-artist-slug",
      });
      const response = await requestApp
        .get(`artists/${profileSlug}`)
        .set("Accept", "application/json");

      assert.equal(response.status, 404);
    });

    it("should return the artist's currency on trackGroups, not 'usd'", async () => {
      const { user } = await createUser({
        email: "eur@test.com",
        currency: "eur",
      });
      const profile = await createProfile(user.id, {
        name: "Euro Artist",
        urlSlug: "euro-artist",
      });
      await createTrackGroup(profile.id, { title: "Euro Album" });

      const response = await requestApp
        .get(`artists/${profile.urlSlug}`)
        .set("Accept", "application/json");

      assert.equal(response.status, 200);
      const trackGroup = response.body.result.trackGroups[0];
      assert.equal(trackGroup.currency, "eur");
    });

    it("should return trackGroup tracks ordered by 'order' asc", async () => {
      const { user } = await createUser({ email: "ordered@test.com" });
      const profile = await createProfile(user.id, {
        name: "Ordered Artist",
        urlSlug: "ordered-artist",
      });
      await createTrackGroup(profile.id, {
        title: "Ordered Album",
        urlSlug: "ordered-album",
        tracks: [
          { title: "third", order: 3 },
          { title: "first", order: 1 },
          { title: "second", order: 2 },
        ],
      });

      const response = await requestApp
        .get(`artists/${profile.urlSlug}`)
        .set("Accept", "application/json");

      assert.equal(response.status, 200);
      const trackGroup = response.body.result.trackGroups[0];
      const titles = trackGroup.tracks.map((t: { title: string }) => t.title);
      assert.deepEqual(titles, ["first", "second", "third"]);
    });

    it("should leave hidden tiers out of subscriptionTiers unless the viewer subscribes to them", async () => {
      const { user } = await createUser({ email: "tiered@test.com" });
      const profile = await createProfile(user.id, { urlSlug: "tiered" });
      await createTier(profile.id, { name: "Listed", minAmount: 500 });
      const hidden = await createTier(profile.id, {
        name: "Hidden",
        minAmount: 900,
        hiddenAt: new Date(),
      });
      const { user: fan, accessToken } = await createUser({
        email: "fan@test.com",
      });
      await createSubscription(fan.id, hidden.id);

      const tierNames = async (cookie?: string) => {
        const request = requestApp.get(`artists/${profile.urlSlug}`);
        if (cookie) request.set("Cookie", [cookie]);
        const response = await request.set("Accept", "application/json");
        return response.body.result.subscriptionTiers.map(
          (tier: { name: string }) => tier.name
        );
      };

      assert.deepEqual(await tierNames(), ["Listed"]);
      assert.deepEqual(await tierNames(`jwt=${accessToken}`), [
        "Listed",
        "Hidden",
      ]);
    });

    it("should not include soft-deleted albums in subscriptionTiers releases", async () => {
      const { user } = await createUser({ email: "tiered@test.com" });
      const profile = await createProfile(user.id, {
        name: "Tiered Artist",
        urlSlug: "tiered-artist",
      });
      const tier = await createTier(profile.id, { minAmount: 500 });
      const keptAlbum = await createTrackGroup(profile.id, {
        title: "Kept Album",
        urlSlug: "kept-album",
      });
      const deletedAlbum = await createTrackGroup(profile.id, {
        title: "Deleted Album",
        urlSlug: "deleted-album",
      });
      await prisma.subscriptionTierRelease.createMany({
        data: [
          { tierId: tier.id, trackGroupId: keptAlbum.id },
          { tierId: tier.id, trackGroupId: deletedAlbum.id },
        ],
      });
      await prisma.trackGroup.delete({ where: { id: deletedAlbum.id } });

      const response = await requestApp
        .get(`artists/${profile.urlSlug}`)
        .set("Accept", "application/json");

      assert.equal(response.status, 200);
      const [returnedTier] = response.body.result.subscriptionTiers;
      const releasedTitles = returnedTier.releases.map(
        (r: { trackGroup: { title: string } }) => r.trackGroup.title
      );
      assert.deepEqual(releasedTitles, ["Kept Album"]);
    });

    it("should only show draft subscriptionTiers releases to the artist", async () => {
      const { user, accessToken } = await createUser({
        email: "tiered@test.com",
      });
      const profile = await createProfile(user.id, {
        urlSlug: "tiered-artist",
      });
      const tier = await createTier(profile.id, { minAmount: 500 });
      const published = await createTrackGroup(profile.id, {
        title: "Published Album",
        urlSlug: "published-album",
      });
      const draft = await createTrackGroup(profile.id, {
        title: "Draft Album",
        urlSlug: "draft-album",
        publishedAt: null,
      });
      await prisma.subscriptionTierRelease.createMany({
        data: [
          { tierId: tier.id, trackGroupId: published.id },
          { tierId: tier.id, trackGroupId: draft.id },
        ],
      });

      const titles = async (token?: string) => {
        const req = requestApp
          .get(`artists/${profile.urlSlug}`)
          .set("Accept", "application/json");
        const response = await (token
          ? req.set("Cookie", [`jwt=${token}`])
          : req);
        assert.equal(response.status, 200);
        return response.body.result.subscriptionTiers[0].releases
          .map((r: { trackGroup: { title: string } }) => r.trackGroup.title)
          .sort();
      };

      assert.deepEqual(await titles(), ["Published Album"]);
      assert.deepEqual(await titles(accessToken), [
        "Draft Album",
        "Published Album",
      ]);
    });

    it("should flag releases that are only available through a subscription tier", async () => {
      const { user } = await createUser({ email: "exclusive@test.com" });
      const profile = await createProfile(user.id, {
        name: "Exclusive Artist",
        urlSlug: "exclusive-artist",
      });
      const tier = await createTier(profile.id, { minAmount: 500 });
      const exclusive = await createTrackGroup(profile.id, {
        title: "Exclusive",
        urlSlug: "exclusive",
        isGettable: false,
      });
      const bonus = await createTrackGroup(profile.id, {
        title: "Bonus",
        urlSlug: "bonus",
        isGettable: true,
      });
      await createTrackGroup(profile.id, {
        title: "Streaming only",
        urlSlug: "streaming-only",
        isGettable: false,
      });
      await prisma.subscriptionTierRelease.createMany({
        data: [
          { tierId: tier.id, trackGroupId: exclusive.id },
          { tierId: tier.id, trackGroupId: bonus.id },
        ],
      });

      const response = await requestApp
        .get(`artists/${profile.urlSlug}`)
        .set("Accept", "application/json");

      assert.equal(response.status, 200);
      const flags = Object.fromEntries(
        response.body.result.trackGroups.map(
          (tg: {
            title: string;
            isSubscriberExclusive: boolean;
            isIncludedInSubscription: boolean;
          }) => [
            tg.title,
            [tg.isIncludedInSubscription, tg.isSubscriberExclusive],
          ]
        )
      );
      assert.deepEqual(flags, {
        Exclusive: [true, true],
        Bonus: [true, false],
        "Streaming only": [false, false],
      });

      const [returnedTier] = response.body.result.subscriptionTiers;
      const tierFlags = Object.fromEntries(
        returnedTier.releases.map(
          (r: {
            trackGroup: { title: string; isSubscriberExclusive: boolean };
          }) => [r.trackGroup.title, r.trackGroup.isSubscriberExclusive]
        )
      );
      assert.deepEqual(tierFlags, { Exclusive: true, Bonus: false });
    });

    it("should return tier releases with tracks and viewer-aware playability", async () => {
      const { user } = await createUser({ email: "playable@test.com" });
      const profile = await createProfile(user.id, {
        name: "Playable Artist",
        urlSlug: "playable-artist",
      });
      const tier = await createTier(profile.id, { minAmount: 500 });
      const album = await createTrackGroup(profile.id, {
        title: "Tiered",
        urlSlug: "tiered",
        tracks: [
          {
            title: "preview",
            isPreview: true,
            order: 1,
            audio: { create: { uploadState: "SUCCESS" } },
          },
          {
            title: "must own",
            isPreview: false,
            order: 2,
            audio: { create: { uploadState: "SUCCESS" } },
          },
        ],
      });
      await prisma.subscriptionTierRelease.create({
        data: { tierId: tier.id, trackGroupId: album.id },
      });

      const playabilityFor = async (accessToken?: string) => {
        const request = requestApp
          .get(`artists/${profile.urlSlug}`)
          .set("Accept", "application/json");
        if (accessToken) {
          request.set("Cookie", [`jwt=${accessToken}`]);
        }
        const response = await request;
        assert.equal(response.status, 200);
        const [returnedTier] = response.body.result.subscriptionTiers;
        return returnedTier.releases[0].trackGroup.tracks.map(
          (t: { isPlayable: boolean }) => t.isPlayable
        );
      };

      assert.deepEqual(await playabilityFor(), [true, false]);

      const { user: subscriber, accessToken } = await createUser({
        email: "subscriber@test.com",
      });
      await createSubscription(subscriber.id, tier.id);
      assert.deepEqual(await playabilityFor(accessToken), [true, false]);

      await createUserTrackGroupPurchase(subscriber.id, album.id);
      assert.deepEqual(await playabilityFor(accessToken), [true, true]);
    });

    it("should return tier releases with the fields the purchase button needs", async () => {
      const { user } = await createUser({
        email: "purchasable@test.com",
        currency: "eur",
      });
      const profile = await createProfile(user.id, {
        name: "Purchasable Artist",
        urlSlug: "purchasable-artist",
      });
      const tier = await createTier(profile.id, { minAmount: 500 });
      const album = await createTrackGroup(profile.id, {
        title: "For sale",
        urlSlug: "for-sale",
        minPrice: 700,
      });
      await prisma.subscriptionTierRelease.create({
        data: { tierId: tier.id, trackGroupId: album.id },
      });

      const response = await requestApp
        .get(`artists/${profile.urlSlug}`)
        .set("Accept", "application/json");

      assert.equal(response.status, 200);
      const [returnedTier] = response.body.result.subscriptionTiers;
      const { trackGroup } = returnedTier.releases[0];
      assert.equal(trackGroup.isPublic, true);
      assert.equal(trackGroup.isPreorder, false);
      assert.equal(trackGroup.minPrice, 700);
      assert.equal(trackGroup.currency, "eur");
      assert.ok(trackGroup.publishedAt);
      assert.equal(trackGroup.paymentToUser, undefined);
    });

    it("should return an empty user.artistLabels for a label with empty roster", async () => {
      const { user: labelUser } = await createUser({
        email: "label@test.com",
        isLabelAccount: true,
      });
      const label = await createProfile(labelUser.id, {
        name: "Empty Label",
        urlSlug: "empty-label",
        type: "LABEL",
      });

      const response = await requestApp
        .get(`artists/${label.urlSlug}`)
        .set("Accept", "application/json");

      assert.equal(response.status, 200);
      assert.equal(response.body.result.user?.artistLabels?.length ?? 0, 0);
    });

    it("should return at least one user.artistLabels entry when the roster has approved artists", async () => {
      const { user: labelUser } = await createUser({
        email: "label2@test.com",
        isLabelAccount: true,
      });
      const label = await createProfile(labelUser.id, {
        name: "Stocked Label",
        urlSlug: "stocked-label",
        type: "LABEL",
      });
      const { user: profileOwner } = await createUser({
        email: "rosterartist@test.com",
      });
      const rosterArtist = await createProfile(profileOwner.id, {
        name: "Roster Artist",
        urlSlug: "roster-artist",
      });
      await prisma.artistLabel.create({
        data: {
          artistId: rosterArtist.id,
          labelUserId: labelUser.id,
          isLabelApproved: true,
          isArtistApproved: true,
        },
      });

      const response = await requestApp
        .get(`artists/${label.urlSlug}`)
        .set("Accept", "application/json");

      assert.equal(response.status, 200);
      assert.equal(response.body.result.user?.artistLabels?.length, 1);
    });

    it("should return the label roster artists' releases with their artist names", async () => {
      const { user: labelUser } = await createUser({
        email: "label4@test.com",
        isLabelAccount: true,
      });
      const label = await createProfile(labelUser.id, {
        name: "Busy Label",
        urlSlug: "busy-label",
        type: "LABEL",
      });
      const { user: profileOwner } = await createUser({
        email: "rosterartist4@test.com",
      });
      const rosterArtist = await createProfile(profileOwner.id, {
        name: "Roster Artist",
        urlSlug: "roster-artist",
      });
      await createTrackGroup(rosterArtist.id, { urlSlug: "roster-release" });
      await prisma.artistLabel.create({
        data: {
          artistId: rosterArtist.id,
          labelUserId: labelUser.id,
          isLabelApproved: true,
          isArtistApproved: true,
        },
      });

      const response = await requestApp
        .get(`artists/${label.urlSlug}`)
        .set("Accept", "application/json");

      assert.equal(response.status, 200);
      const rosterReleases =
        response.body.result.user.artistLabels[0].artist.trackGroups;
      assert.equal(rosterReleases.length, 1);
      assert.deepEqual(
        rosterReleases[0].releaseArtists.map((a: { name: string }) => a.name),
        ["Roster Artist"]
      );
    });

    it("should name the profile as the artist of its releases that credit nobody", async () => {
      const { user } = await createUser({ email: "plain@test.com" });
      const artist = await createProfile(user.id, {
        name: "Plain Artist",
        urlSlug: "plain-artist",
      });
      await createTrackGroup(artist.id, { urlSlug: "plain-release" });

      const response = await requestApp
        .get(`artists/${artist.urlSlug}`)
        .set("Accept", "application/json");

      assert.equal(response.status, 200);
      const release = response.body.result.trackGroups[0];
      assert.equal(release.releaseArtistsSource, "owner");
      assert.deepEqual(
        release.releaseArtists.map((a: { name: string; urlSlug: string }) => [
          a.name,
          a.urlSlug,
        ]),
        [["Plain Artist", "plain-artist"]]
      );
    });

    it("should not include soft-deleted roster artists in user.artistLabels", async () => {
      const { user: labelUser } = await createUser({
        email: "label3@test.com",
        isLabelAccount: true,
      });
      const label = await createProfile(labelUser.id, {
        name: "Label With Deleted Member",
        urlSlug: "label-with-deleted",
        type: "LABEL",
      });
      const { user: deletedProfileUser } = await createUser({
        email: "deletedrosterartist@test.com",
      });
      const deletedProfile = await createProfile(deletedProfileUser.id, {
        name: "Deleted Roster Artist",
        urlSlug: "deleted-roster-artist",
      });
      await prisma.artistLabel.create({
        data: {
          artistId: deletedProfile.id,
          labelUserId: labelUser.id,
          isLabelApproved: true,
          isArtistApproved: true,
        },
      });
      await prisma.profile.update({
        where: { id: deletedProfile.id },
        data: { deletedAt: new Date() },
      });

      const response = await requestApp
        .get(`artists/${label.urlSlug}`)
        .set("Accept", "application/json");

      assert.equal(response.status, 200);
      assert.equal(response.body.result.user?.artistLabels?.length ?? 0, 0);
    });

    it("should not include unapproved roster relationships in user.artistLabels", async () => {
      const { user: labelUser } = await createUser({
        email: "label4@test.com",
        isLabelAccount: true,
      });
      const label = await createProfile(labelUser.id, {
        name: "Pending Label",
        urlSlug: "pending-label",
        type: "LABEL",
      });
      const { user: profileOwner } = await createUser({
        email: "pendingrosterartist@test.com",
      });
      const pendingArtist = await createProfile(profileOwner.id, {
        name: "Pending Roster Artist",
        urlSlug: "pending-roster-artist",
      });
      await prisma.artistLabel.create({
        data: {
          artistId: pendingArtist.id,
          labelUserId: labelUser.id,
          isLabelApproved: true,
          isArtistApproved: false,
        },
      });

      const response = await requestApp
        .get(`artists/${label.urlSlug}`)
        .set("Accept", "application/json");

      assert.equal(response.status, 200);
      assert.equal(response.body.result.user?.artistLabels?.length ?? 0, 0);
    });
  });

  describe("/{id} posts", () => {
    const setup = async () => {
      const { user } = await createUser({ email: "artist@artist.com" });
      const profile = await createProfile(user.id);
      const freeTier = await createTier(profile.id, {
        minAmount: 0,
        isDefaultTier: true,
      });
      const paidTier = await createTier(profile.id, { minAmount: 500 });
      await prisma.post.create({
        data: {
          title: "Paid post",
          urlSlug: "paid-post",
          profileId: profile.id,
          isPublic: false,
          isDraft: false,
          publishedAt: new Date(),
          content: "<p>teaser</p><p>supporters only</p>",
          minimumSubscriptionTierId: paidTier.id,
        },
      });
      const { user: fan, accessToken } = await createUser({
        email: "fan@artist.com",
      });
      const getPost = async () => {
        const response = await requestApp
          .get(`artists/${profile.id}`)
          .set("Cookie", [`jwt=${accessToken}`])
          .set("Accept", "application/json");
        assert.equal(response.status, 200);
        return response.body.result.posts[0];
      };
      return { fan, freeTier, paidTier, getPost };
    };

    it("should hide paid post content from a free follower", async () => {
      const { fan, freeTier, getPost } = await setup();
      await createSubscription(fan.id, freeTier.id, 0);

      const post = await getPost();
      assert.equal(post.isContentHidden, true);
      assert.ok(!post.content.includes("supporters only"));
    });

    it("should hide paid post content from a cancelled subscriber", async () => {
      const { fan, paidTier, getPost } = await setup();
      await createSubscription(fan.id, paidTier.id, 500, {
        deletedAt: new Date(),
      });

      const post = await getPost();
      assert.equal(post.isContentHidden, true);
      assert.ok(!post.content.includes("supporters only"));
    });

    it("should show paid post content to a paying subscriber", async () => {
      const { fan, paidTier, getPost } = await setup();
      await createSubscription(fan.id, paidTier.id, 500);

      const post = await getPost();
      assert.equal(post.isContentHidden, false);
      assert.ok(post.content.includes("supporters only"));
    });
  });
});
