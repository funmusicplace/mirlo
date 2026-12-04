import assert from "node:assert";

import prisma from "@mirlo/prisma";
import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";

import {
  clearTables,
  createFundraiser,
  createFundraiserPledge,
  createMerch,
  createProfile,
  createSubscription,
  createTier,
  createTrack,
  createTrackGroup,
  createTrackPlay,
  createUser,
} from "../../utils";
import { requestApp } from "../utils";

const getSupported = (userId: number, accessToken: string, query = "") =>
  requestApp
    .get(`users/${userId}/supportedProfiles${query}`)
    .set("Cookie", [`jwt=${accessToken}`])
    .set("Accept", "application/json");

const purchase = async (
  userId: number,
  trackGroupId: number,
  amount: number,
  createdAt = new Date()
) => {
  const transaction = await prisma.userTransaction.create({
    data: { userId, amount, currency: "usd", paymentStatus: "COMPLETED" },
  });
  return prisma.userTrackGroupPurchase.create({
    data: {
      userId,
      trackGroupId,
      userTransactionId: transaction.id,
      createdAt,
    },
  });
};

describe("users/{userId}/supportedProfiles", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  it("lists paid and free releases under their profile without amounts", async () => {
    const { user: fan, accessToken } = await createUser({
      email: "fan@test.com",
    });
    const { user: artistUser } = await createUser({
      email: "artist@test.com",
    });
    const profile = await createProfile(artistUser.id);
    const bought = await createTrackGroup(profile.id, {
      title: "Bought",
      urlSlug: "bought",
    });
    const claimed = await createTrackGroup(profile.id, {
      title: "Claimed",
      urlSlug: "claimed",
    });
    await purchase(fan.id, bought.id, 1000);
    await purchase(fan.id, claimed.id, 0);

    const response = await getSupported(fan.id, accessToken);

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.results.length, 1);
    const [result] = response.body.results;
    assert.deepEqual(Object.keys(result).sort(), [
      "firstAt",
      "lastAt",
      "paid",
      "plays",
      "profile",
      "releases",
      "sources",
    ]);
    assert.equal(result.profile.id, profile.id);
    assert.equal(result.paid, true);
    assert.deepEqual(result.sources.sort(), ["free", "purchase"]);
    const releases = Object.fromEntries(
      result.releases.map((r: { trackGroup: { id: number } }) => [
        r.trackGroup.id,
        r,
      ])
    );
    assert.deepEqual(Object.keys(releases[bought.id]).sort(), [
      "firstAt",
      "lastAt",
      "paid",
      "plays",
      "sources",
      "trackGroup",
    ]);
    assert.equal(releases[bought.id].paid, true);
    assert.deepEqual(releases[bought.id].sources, ["purchase"]);
    assert.equal(releases[claimed.id].paid, false);
    assert.deepEqual(releases[claimed.id].sources, ["free"]);
    assert.ok(releases[bought.id].trackGroup.cover.sizes);
  });

  it("counts every kind of support", async () => {
    const { user: fan, accessToken } = await createUser({
      email: "fan@test.com",
    });
    const { user: artistUser } = await createUser({
      email: "artist@test.com",
    });
    const make = (urlSlug: string) => createProfile(artistUser.id, { urlSlug });

    const merchProfile = await make("merch");
    const merch = await createMerch(merchProfile.id);
    await prisma.merchPurchase.create({
      data: {
        merchId: merch.id,
        userId: fan.id,
        quantity: 1,
        fulfillmentStatus: "NO_PROGRESS",
      },
    });

    const tipProfile = await make("tip");
    await prisma.userProfileTip.create({
      data: { userId: fan.id, profileId: tipProfile.id },
    });

    const subscriptionProfile = await make("subscription");
    const tier = await createTier(subscriptionProfile.id);
    await createSubscription(fan.id, tier.id, 500);

    const pledgeProfile = await make("pledge");
    const fundraiser = await createFundraiser(pledgeProfile.id);
    await createFundraiserPledge(fundraiser.id, fan.id);

    const favoriteProfile = await make("favorite");
    const favoriteRelease = await createTrackGroup(favoriteProfile.id);
    const favoriteTrack = await createTrack(favoriteRelease.id);
    await prisma.userTrackFavorite.create({
      data: { userId: fan.id, trackId: favoriteTrack.id },
    });

    const playProfile = await make("play");
    const playRelease = await createTrackGroup(playProfile.id, {
      urlSlug: "played",
    });
    const playTrack = await createTrack(playRelease.id);
    await createTrackPlay(playTrack.id, { userId: fan.id });
    await createTrackPlay(playTrack.id, { userId: fan.id });

    const trackProfile = await make("track");
    const trackRelease = await createTrackGroup(trackProfile.id, {
      urlSlug: "single",
    });
    const singleTrack = await createTrack(trackRelease.id);
    const transaction = await prisma.userTransaction.create({
      data: { userId: fan.id, amount: 100, currency: "usd" },
    });
    await prisma.userTrackPurchase.create({
      data: {
        userId: fan.id,
        trackId: singleTrack.id,
        transactionId: transaction.id,
      },
    });

    const response = await getSupported(fan.id, accessToken);

    assert.equal(response.statusCode, 200);
    const byProfile = Object.fromEntries(
      response.body.results.map(
        (r: { profile: { id: number }; sources: string[]; paid: boolean }) => [
          r.profile.id,
          r,
        ]
      )
    );
    assert.equal(response.body.results.length, 7);
    assert.deepEqual(byProfile[merchProfile.id].sources, ["merch"]);
    assert.deepEqual(byProfile[tipProfile.id].sources, ["tip"]);
    assert.deepEqual(byProfile[subscriptionProfile.id].sources, [
      "subscription",
    ]);
    assert.equal(byProfile[subscriptionProfile.id].paid, true);
    assert.deepEqual(byProfile[pledgeProfile.id].sources, ["pledge"]);
    assert.equal(byProfile[pledgeProfile.id].paid, false);
    assert.deepEqual(byProfile[favoriteProfile.id].sources, ["favorite"]);
    assert.deepEqual(byProfile[playProfile.id].sources, ["play"]);
    assert.equal(byProfile[playProfile.id].releases.length, 1);
    assert.equal(byProfile[playProfile.id].plays, 2);
    assert.equal(byProfile[playProfile.id].releases[0].plays, 2);
    assert.equal(byProfile[merchProfile.id].plays, 0);
    assert.deepEqual(byProfile[trackProfile.id].sources, ["purchase"]);
    assert.equal(byProfile[trackProfile.id].releases.length, 1);
  });

  it("filters by year and orders by the most recent support", async () => {
    const { user: fan, accessToken } = await createUser({
      email: "fan@test.com",
    });
    const { user: artistUser } = await createUser({
      email: "artist@test.com",
    });
    const older = await createProfile(artistUser.id, { urlSlug: "older" });
    const newer = await createProfile(artistUser.id, { urlSlug: "newer" });
    const lastYear = await createProfile(artistUser.id, {
      urlSlug: "last-year",
    });
    const olderRelease = await createTrackGroup(older.id);
    const newerRelease = await createTrackGroup(newer.id);
    const lastYearRelease = await createTrackGroup(lastYear.id);
    await purchase(fan.id, olderRelease.id, 500, new Date("2026-02-01"));
    await purchase(fan.id, newerRelease.id, 500, new Date("2026-11-01"));
    await prisma.userProfileTip.create({
      data: {
        userId: fan.id,
        profileId: newer.id,
        datePurchased: new Date("2026-03-01"),
      },
    });
    await purchase(fan.id, lastYearRelease.id, 500, new Date("2025-12-31"));

    const in2026 = await getSupported(fan.id, accessToken, "?year=2026");
    const allTime = await getSupported(fan.id, accessToken);
    const badYear = await getSupported(fan.id, accessToken, "?year=soon");

    assert.equal(badYear.statusCode, 400);
    assert.equal(in2026.statusCode, 200);
    assert.deepEqual(
      in2026.body.results.map((r: { profile: { id: number } }) => r.profile.id),
      [newer.id, older.id]
    );
    assert.equal(in2026.body.results[0].firstAt, "2026-03-01T00:00:00.000Z");
    assert.equal(in2026.body.results[0].lastAt, "2026-11-01T00:00:00.000Z");
    assert.deepEqual(
      allTime.body.results.map(
        (r: { profile: { id: number } }) => r.profile.id
      ),
      [newer.id, older.id, lastYear.id]
    );
  });

  it("leaves out the user's own and listener profiles and unpublished releases", async () => {
    const { user: fan, accessToken } = await createUser({
      email: "fan@test.com",
    });
    const { user: artistUser } = await createUser({
      email: "artist@test.com",
    });
    const own = await createProfile(fan.id, { urlSlug: "own" });
    const listener = await createProfile(artistUser.id, {
      urlSlug: "listener",
    });
    await prisma.profile.update({
      where: { id: listener.id },
      data: { isListenerProfile: true },
    });
    const artist = await createProfile(artistUser.id, { urlSlug: "artist" });
    const ownRelease = await createTrackGroup(own.id);
    const draft = await createTrackGroup(artist.id, { publishedAt: null });
    await purchase(fan.id, ownRelease.id, 500);
    await purchase(fan.id, draft.id, 500);
    await prisma.userProfileTip.create({
      data: { userId: fan.id, profileId: listener.id },
    });

    const response = await getSupported(fan.id, accessToken);

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.results.length, 1);
    assert.equal(response.body.results[0].profile.id, artist.id);
    assert.deepEqual(response.body.results[0].releases, []);
  });

  it("is only available to the user themself", async () => {
    const { user: fan } = await createUser({ email: "fan@test.com" });
    const { accessToken: otherToken } = await createUser({
      email: "other@test.com",
    });

    const other = await getSupported(fan.id, otherToken);
    const loggedOut = await requestApp
      .get(`users/${fan.id}/supportedProfiles`)
      .set("Accept", "application/json");

    assert.equal(other.statusCode, 403);
    assert.equal(loggedOut.statusCode, 401);
  });
});
