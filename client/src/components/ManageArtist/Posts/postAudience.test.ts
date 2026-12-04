import { describe, expect, test } from "vitest";

import { getPostAudience } from "./postAudience";

const tier = (
  id: number,
  name: string,
  minAmount: number,
  isDefaultTier = false
) => ({ id, name, minAmount, isDefaultTier }) as ArtistSubscriptionTier;

const tiers = [
  tier(1, "Follow", 0, true),
  tier(2, "Bronze", 500),
  tier(3, "Silver", 1000),
  tier(4, "Gold", 2000),
];

const addressedTo = (...ids: number[]) =>
  ({
    isPublic: false,
    postSubscriptionTiers: ids.map((id) => ({ profileSubscriptionTierId: id })),
  }) as unknown as Post;

const withMinimumTier = (id: number) =>
  ({ isPublic: false, minimumSubscriptionTierId: id }) as Post;

describe("getPostAudience", () => {
  test("public posts", () => {
    expect(getPostAudience({ isPublic: true } as Post, tiers)).toEqual({
      kind: "public",
    });
  });

  test("a minimum tier that is the default tier reaches every follower", () => {
    expect(getPostAudience(withMinimumTier(1), tiers)).toEqual({
      kind: "followers",
    });
  });

  test("a post with no tier chosen reaches every follower", () => {
    expect(getPostAudience({ isPublic: false } as Post, tiers)).toEqual({
      kind: "followers",
    });
  });

  test("paid only and free only", () => {
    expect(getPostAudience(addressedTo(2, 3, 4), tiers)).toEqual({
      kind: "paid",
    });
    expect(getPostAudience(addressedTo(1), tiers)).toEqual({ kind: "free" });
  });

  test("every tier of an artist without a follow tier is paid only", () => {
    const paidTiers = tiers.filter((t) => !t.isDefaultTier);
    expect(getPostAudience(addressedTo(2, 3, 4), paidTiers)).toEqual({
      kind: "paid",
    });
    expect(getPostAudience(withMinimumTier(2), paidTiers)).toEqual({
      kind: "paid",
    });
  });

  test("a single tier shows its name", () => {
    expect(getPostAudience(addressedTo(3), tiers)).toEqual({
      kind: "tier",
      tierName: "Silver",
    });
  });

  test("a tier and every pricier one", () => {
    expect(getPostAudience(addressedTo(3, 4), tiers)).toEqual({
      kind: "tierAndAbove",
      tierName: "Silver",
    });
    expect(getPostAudience(withMinimumTier(3), tiers)).toEqual({
      kind: "tierAndAbove",
      tierName: "Silver",
    });
  });

  test("a selection with gaps counts the tiers", () => {
    expect(getPostAudience(addressedTo(2, 4), tiers)).toEqual({
      kind: "tierCount",
      count: 2,
    });
  });

  test("nothing while the tiers are still loading", () => {
    expect(getPostAudience(withMinimumTier(3), [])).toBeUndefined();
  });
});
