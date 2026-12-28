import * as dotenv from "dotenv";

dotenv.config();
import assert from "assert";

import { describe, it } from "mocha";
import prisma from "@mirlo/prisma";

import {
  grantReleaseToExistingSubscribers,
  grantSubscriptionTierMerch,
  grantSubscriptionTierReleases,
  registerSubscription,
} from "../../src/utils/subscriptionTier";
import {
  clearTables,
  createArtist,
  createMerch,
  createTier,
  createTrackGroup,
  createUser,
} from "../utils";

describe("registerSubscription", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  it("converts an existing free follow-tier row instead of creating a second row for the same artist", async () => {
    const { user: artistUser } = await createUser({
      email: "artist@example.com",
    });
    const { user: follower } = await createUser({
      email: "follower@example.com",
    });

    const artist = await createArtist(artistUser.id, {
      name: "Test artist",
      userId: artistUser.id,
      enabled: true,
      subscriptionTiers: {
        create: [
          { name: "Follow", isDefaultTier: true },
          { name: "Paid tier", minAmount: 4 },
        ],
      },
    });
    const freeTier = artist.subscriptionTiers![0];
    const paidTier = artist.subscriptionTiers![1];

    const freeSubscription = await prisma.profileUserSubscription.create({
      data: {
        profileSubscriptionTierId: freeTier.id,
        userId: follower.id,
        amount: 0,
      },
    });

    await registerSubscription({
      tierId: paidTier.id,
      userId: follower.id,
      amount: 500,
      paymentProcessorKey: "sub_paid_new",
      stripeAccountId: "acct_test",
    });

    const rows = await prisma.profileUserSubscription.findMany({
      where: {
        userId: follower.id,
        profileSubscriptionTier: { profileId: artist.id },
      },
    });

    assert.equal(
      rows.length,
      1,
      "should still have exactly one row for this user+artist, not a duplicate"
    );
    assert.equal(rows[0].id, freeSubscription.id, "should reuse the same row");
    assert.equal(rows[0].profileSubscriptionTierId, paidTier.id);
    assert.equal(rows[0].stripeSubscriptionKey, "sub_paid_new");
    assert.equal(rows[0].amount, 500);
  });

  it("converts a free promo on the same tier in place and clears its expiry, retiring nothing else", async () => {
    const { user: artistUser } = await createUser({
      email: "artist-promo@example.com",
    });
    const { user: fan } = await createUser({ email: "fan-promo@example.com" });

    const artist = await createArtist(artistUser.id, {
      name: "Promo artist",
      userId: artistUser.id,
      enabled: true,
      subscriptionTiers: {
        create: [
          { name: "Follow", isDefaultTier: true },
          { name: "Paid tier", minAmount: 4 },
        ],
      },
    });
    const freeTier = artist.subscriptionTiers![0];
    const paidTier = artist.subscriptionTiers![1];

    await prisma.profileUserSubscription.create({
      data: {
        profileSubscriptionTierId: freeTier.id,
        userId: fan.id,
        amount: 0,
      },
    });
    const promo = await prisma.profileUserSubscription.create({
      data: {
        profileSubscriptionTierId: paidTier.id,
        userId: fan.id,
        amount: 0,
        shippingAddress: { name: "Promo Fan" },
        expiresAt: new Date(Date.now() + 86400000),
      },
    });

    const result = await registerSubscription({
      tierId: paidTier.id,
      userId: fan.id,
      amount: 500,
      paymentProcessorKey: "sub_promo_paid",
      stripeAccountId: "acct_test",
    });

    assert.equal(result.id, promo.id);
    const row = await prisma.profileUserSubscription.findFirstOrThrow({
      where: { id: promo.id },
    });
    assert.equal(row.stripeSubscriptionKey, "sub_promo_paid");
    assert.equal(row.expiresAt, null);
    assert.deepEqual(row.shippingAddress, { name: "Promo Fan" });
  });

  it("creates a new row when the user has no existing subscription for this artist", async () => {
    const { user: artistUser } = await createUser({
      email: "artist2@example.com",
    });
    const { user: follower } = await createUser({
      email: "follower2@example.com",
    });

    const artist = await createArtist(artistUser.id, {
      name: "Test artist 2",
      userId: artistUser.id,
      enabled: true,
      subscriptionTiers: {
        create: [{ name: "Paid tier", minAmount: 4 }],
      },
    });
    const paidTier = artist.subscriptionTiers![0];

    await registerSubscription({
      tierId: paidTier.id,
      userId: follower.id,
      amount: 500,
      paymentProcessorKey: "sub_paid_fresh",
      stripeAccountId: "acct_test",
    });

    const rows = await prisma.profileUserSubscription.findMany({
      where: { userId: follower.id, profileSubscriptionTierId: paidTier.id },
    });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].stripeSubscriptionKey, "sub_paid_fresh");
  });

  it("does not touch a free row belonging to a different artist", async () => {
    const { user: artistUser } = await createUser({
      email: "artist3@example.com",
    });
    const { user: otherArtistUser } = await createUser({
      email: "otherartist3@example.com",
    });
    const { user: follower } = await createUser({
      email: "follower3@example.com",
    });

    const otherArtist = await createArtist(otherArtistUser.id, {
      name: "Other artist",
      userId: otherArtistUser.id,
      enabled: true,
      subscriptionTiers: {
        create: [{ name: "Follow", isDefaultTier: true }],
      },
    });
    const otherArtistFreeTier = otherArtist.subscriptionTiers![0];

    const artist = await createArtist(artistUser.id, {
      name: "Test artist 3",
      userId: artistUser.id,
      enabled: true,
      subscriptionTiers: {
        create: [{ name: "Paid tier", minAmount: 4 }],
      },
    });
    const paidTier = artist.subscriptionTiers![0];

    const unrelatedFreeSubscription =
      await prisma.profileUserSubscription.create({
        data: {
          profileSubscriptionTierId: otherArtistFreeTier.id,
          userId: follower.id,
          amount: 0,
        },
      });

    await registerSubscription({
      tierId: paidTier.id,
      userId: follower.id,
      amount: 500,
      paymentProcessorKey: "sub_paid_unrelated",
      stripeAccountId: "acct_test",
    });

    const unrelatedAfter = await prisma.profileUserSubscription.findFirst({
      where: { id: unrelatedFreeSubscription.id },
    });
    assert.ok(
      unrelatedAfter,
      "unrelated artist's free row should be untouched"
    );
    assert.equal(unrelatedAfter?.stripeSubscriptionKey, null);

    const paidRows = await prisma.profileUserSubscription.findMany({
      where: { userId: follower.id, profileSubscriptionTierId: paidTier.id },
    });
    assert.equal(paidRows.length, 1);
    assert.equal(paidRows[0].stripeSubscriptionKey, "sub_paid_unrelated");
  });
});

describe("granting tier releases", () => {
  beforeEach(async () => {
    await clearTables();
  });

  const setUp = async () => {
    const { user: artistUser } = await createUser({
      email: "artist@example.com",
    });
    const { user: fan } = await createUser({ email: "fan@example.com" });
    const artist = await createArtist(artistUser.id);
    const tier = await createTier(artist.id, { name: "Paid", minAmount: 4 });
    const trackGroup = await createTrackGroup(artist.id);
    await prisma.userWishlistItem.create({
      data: { userId: fan.id, trackGroupId: trackGroup.id },
    });
    return { fan, tier, trackGroup };
  };

  it("removes granted releases from a new subscriber's wishlist", async () => {
    const { fan, tier, trackGroup } = await setUp();
    await prisma.subscriptionTierRelease.create({
      data: { tierId: tier.id, trackGroupId: trackGroup.id },
    });

    await grantSubscriptionTierReleases({ userId: fan.id, tierId: tier.id });

    assert.equal(
      await prisma.userWishlistItem.count({ where: { userId: fan.id } }),
      0
    );
  });

  it("removes a newly added release from existing subscribers' wishlists", async () => {
    const { fan, tier, trackGroup } = await setUp();
    await prisma.profileUserSubscription.create({
      data: {
        userId: fan.id,
        profileSubscriptionTierId: tier.id,
        amount: 400,
      },
    });

    await grantReleaseToExistingSubscribers({
      tierId: tier.id,
      trackGroupId: trackGroup.id,
    });

    assert.equal(
      await prisma.userWishlistItem.count({ where: { userId: fan.id } }),
      0
    );
  });
});

describe("granting tier merch", () => {
  beforeEach(async () => {
    await clearTables();
  });

  it("creates one order per subscription, however often it's called", async () => {
    const { user: artistUser } = await createUser({
      email: "artist@example.com",
    });
    const { user: fan } = await createUser({ email: "fan@example.com" });
    const artist = await createArtist(artistUser.id);
    const tier = await createTier(artist.id, { collectAddress: true });
    const merch = await createMerch(artist.id);
    await prisma.subscriptionTierMerch.create({
      data: { tierId: tier.id, merchId: merch.id },
    });
    const subscription = await prisma.profileUserSubscription.create({
      data: {
        userId: fan.id,
        profileSubscriptionTierId: tier.id,
        amount: 400,
        shippingAddress: { city: "Montreal" },
      },
    });

    const first = await grantSubscriptionTierMerch(subscription.id);
    const second = await grantSubscriptionTierMerch(subscription.id);

    assert.deepEqual(
      first.map((m) => m.id),
      [merch.id]
    );
    assert.deepEqual(second, []);
    const orders = await prisma.merchPurchase.findMany();
    assert.equal(orders.length, 1);
    assert.equal(orders[0].profileUserSubscriptionId, subscription.id);
    assert.deepEqual(orders[0].shippingAddress, { city: "Montreal" });
  });
});
