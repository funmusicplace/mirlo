import { tiersForPost } from "./PostForm";

export type PostAudience =
  | { kind: "public" }
  | { kind: "followers" }
  | { kind: "paid" }
  | { kind: "free" }
  | { kind: "tier"; tierName: string }
  | { kind: "tierAndAbove"; tierName: string }
  | { kind: "tierCount"; count: number };

const sameIds = (a: string[], b: string[]) =>
  a.length === b.length && a.every((id) => b.includes(id));

const priceOf = (tier: ArtistSubscriptionTier) => tier.minAmount ?? 0;

export const getPostAudience = (
  post: Pick<
    Post,
    "isPublic" | "postSubscriptionTiers" | "minimumSubscriptionTierId"
  >,
  tiers: ArtistSubscriptionTier[]
): PostAudience | undefined => {
  if (post.isPublic) {
    return { kind: "public" };
  }

  const selectedIds = tiersForPost(post, tiers);
  if (!selectedIds) {
    return undefined;
  }

  const allIds = tiers.map((tier) => `${tier.id}`);
  const hasDefaultTier = tiers.some((tier) => tier.isDefaultTier);
  if (
    selectedIds.length === 0 ||
    (hasDefaultTier && sameIds(selectedIds, allIds))
  ) {
    return { kind: "followers" };
  }

  const ids = (list: ArtistSubscriptionTier[]) =>
    list.map((tier) => `${tier.id}`);
  if (sameIds(selectedIds, ids(tiers.filter((tier) => !tier.isDefaultTier)))) {
    return { kind: "paid" };
  }
  if (sameIds(selectedIds, ids(tiers.filter((tier) => tier.isDefaultTier)))) {
    return { kind: "free" };
  }

  const selected = tiers.filter((tier) => selectedIds.includes(`${tier.id}`));
  if (selected.length === 0) {
    return undefined;
  }
  if (selected.length === 1) {
    return { kind: "tier", tierName: selected[0].name };
  }
  const cheapest = selected.reduce((low, tier) =>
    priceOf(tier) < priceOf(low) ? tier : low
  );
  const fromCheapestUp = tiers.filter(
    (tier) => priceOf(tier) >= priceOf(cheapest)
  );

  if (sameIds(selectedIds, ids(fromCheapestUp))) {
    return { kind: "tierAndAbove", tierName: cheapest.name };
  }
  return { kind: "tierCount", count: selected.length };
};
