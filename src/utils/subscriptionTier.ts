import prisma, { PrismaTransactionClient } from "@mirlo/prisma";
import { Prisma } from "@mirlo/prisma/client";

import logger from "../logger";

import { AppError } from "./error";
import { generateUniqueSlug } from "./generateSlug";
import { removeOwnedFromWishlist } from "./wishlistOwned";

export const subscriptionTierOrderBy: Prisma.ProfileSubscriptionTierOrderByWithRelationInput[] =
  [{ order: { sort: "asc", nulls: "last" } }, { minAmount: "asc" }];

export const activeTierSubscriptionWhere: Prisma.ProfileUserSubscriptionWhereInput =
  { deletedAt: null, user: { deletedAt: null } };

export const parseMaxSubscribers = (value: unknown) => {
  if (value === undefined) {
    return undefined;
  }
  if (value === null || value === "") {
    return null;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new AppError({
      httpCode: 400,
      description: "The subscriber limit must be a whole number above 0",
    });
  }
  return parsed;
};

export const isTierSoldOut = (
  tier: { maxSubscribers: number | null },
  activeSubscriberCount: number
) =>
  tier.maxSubscribers !== null && activeSubscriberCount >= tier.maxSubscribers;

const excludeBuyer = ({
  userId,
  userEmail,
}: {
  userId?: number;
  userEmail?: string;
}): Prisma.ProfileUserSubscriptionWhereInput => {
  if (userId) {
    return { userId: { not: userId } };
  }
  if (userEmail) {
    return {
      user: {
        deletedAt: null,
        NOT: { email: { equals: userEmail, mode: "insensitive" } },
      },
    };
  }
  return {};
};

export const assertTierHasRoom = async (
  tier: { id: number; maxSubscribers: number | null },
  buyer: { userId?: number; userEmail?: string }
) => {
  if (tier.maxSubscribers === null) {
    return;
  }
  const others = await prisma.profileUserSubscription.count({
    where: {
      ...activeTierSubscriptionWhere,
      profileSubscriptionTierId: tier.id,
      ...excludeBuyer(buyer),
    },
  });
  if (isTierSoldOut(tier, others)) {
    throw new AppError({
      httpCode: 409,
      description: "This subscription tier is sold out",
    });
  }
};

export const generateUniqueTierSlug = (
  profileId: number,
  name: string,
  excludeTierId?: number
) =>
  generateUniqueSlug(name, "tier", async (urlSlug) =>
    Boolean(
      await prisma.profileSubscriptionTier.findFirst({
        where: {
          profileId,
          urlSlug,
          deletedAt: {},
          ...(excludeTierId ? { id: { not: excludeTierId } } : {}),
        },
        select: { id: true },
      })
    )
  );

export const hasSubscriptionTiers = async (profileId: number) => {
  const count = await prisma.profileSubscriptionTier.count({
    where: {
      profileId,
      isDefaultTier: false,
      deletedAt: null,
      hiddenAt: null,
    },
  });
  return count > 0;
};

export const registerSubscription = async ({
  tierId,
  userId,
  amount,
  paymentProcessorKey,
  stripeAccountId,
  platformCut = null,
  shippingAddress = null,
  nextBillingDate = null,
}: {
  tierId: number;
  userId: number;
  amount: number;
  paymentProcessorKey: string;
  stripeAccountId: string;
  platformCut?: number | null;
  shippingAddress?: object | null;
  nextBillingDate?: Date | null;
}) => {
  const tier = await prisma.profileSubscriptionTier.findFirst({
    where: { id: Number(tierId) },
    select: { profileId: true },
  });

  const existingSubscription =
    (await prisma.profileUserSubscription.findFirst({
      where: { userId, profileSubscriptionTierId: tierId },
    })) ??
    (tier
      ? await prisma.profileUserSubscription.findFirst({
          where: {
            userId,
            stripeSubscriptionKey: null,
            profileSubscriptionTier: { profileId: tier.profileId },
          },
        })
      : null);

  const keptName = (
    existingSubscription?.shippingAddress as { name?: string } | null
  )?.name;

  const updateData = {
    profileSubscriptionTierId: Number(tierId),
    userId: Number(userId),
    amount,
    deletedAt: null,
    deleteReason: null, // Clear any stale reason from a prior cancellation of this same tier row
    platformCut,
    stripeSubscriptionKey: paymentProcessorKey,
    stripeAccountId,
    shippingAddress: shippingAddress ?? (keptName ? { name: keptName } : null),
    nextBillingDate,
    expiresAt: null,
  };

  const includeArgs = {
    user: true,
    profileSubscriptionTier: {
      include: {
        profile: {
          include: {
            user: true,
          },
        },
      },
    },
  };

  let profileUserSubscription;
  if (existingSubscription) {
    profileUserSubscription = await prisma.profileUserSubscription.update({
      where: { id: existingSubscription.id },
      data: updateData,
      include: includeArgs,
    });
  } else {
    profileUserSubscription = await prisma.profileUserSubscription.upsert({
      create: {
        profileSubscriptionTierId: tierId,
        userId: userId,
        amount: amount,
        deletedAt: null,
        stripeSubscriptionKey: paymentProcessorKey,
        stripeAccountId,
        platformCut,
        shippingAddress,
        nextBillingDate,
      },
      update: updateData,
      where: {
        userId_profileSubscriptionTierId: {
          userId: Number(userId),
          profileSubscriptionTierId: Number(tierId),
        },
      },
      include: includeArgs,
    });
  }

  await prisma.notification.create({
    data: {
      notificationType: "USER_SUBSCRIBED_TO_YOU",
      profileId: profileUserSubscription.profileSubscriptionTier.profileId,
      userId: profileUserSubscription.profileSubscriptionTier.profile.userId,
      relatedUserId: Number(userId),
      subscriptionId: profileUserSubscription.id,
    },
  });

  logger.info(`Updated/created ${profileUserSubscription.id}`);

  return profileUserSubscription;
};

export const retireOtherTierSubscriptions = async ({
  userId,
  tierId,
  profileId,
}: {
  userId: number;
  tierId: number;
  profileId: number;
}) => {
  const where = {
    userId,
    deletedAt: null,
    profileSubscriptionTierId: { not: tierId },
    profileSubscriptionTier: { profileId },
  };
  await prisma.profileUserSubscription.updateMany({
    where,
    data: { deleteReason: "TIER_SWITCHED" },
  });
  await prisma.profileUserSubscription.deleteMany({ where });
};

export const grantSubscriptionTierReleases = async (
  {
    userId,
    tierId,
    userTransactionId = null,
  }: {
    userId: number;
    tierId: number;
    userTransactionId?: string | null;
  },
  tx: PrismaTransactionClient = prisma
) => {
  const releases = await tx.subscriptionTierRelease.findMany({
    where: { tierId },
  });

  await Promise.all(
    releases.map((release) =>
      tx.userTrackGroupPurchase.upsert({
        where: {
          userId_trackGroupId: {
            userId,
            trackGroupId: release.trackGroupId,
          },
        },
        update: {},
        create: {
          userId,
          trackGroupId: release.trackGroupId,
          userTransactionId: userTransactionId ?? undefined,
          proGratis: true,
        },
      })
    )
  );

  await removeOwnedFromWishlist(
    userId,
    { trackGroupIds: releases.map((release) => release.trackGroupId) },
    tx
  );

  return releases.length;
};

export const grantSubscriptionTierMerch = async (
  profileUserSubscriptionId: number,
  tx: PrismaTransactionClient = prisma
) => {
  const subscription = await tx.profileUserSubscription.findUniqueOrThrow({
    where: { id: profileUserSubscriptionId },
  });
  const tierMerch = await tx.subscriptionTierMerch.findMany({
    where: {
      tierId: subscription.profileSubscriptionTierId,
      merch: {
        deletedAt: null,
        purchases: { none: { profileUserSubscriptionId } },
      },
    },
    include: { merch: true },
  });
  await tx.merchPurchase.createMany({
    data: tierMerch.map(({ merchId }) => ({
      merchId,
      userId: subscription.userId,
      profileUserSubscriptionId,
      quantity: 1,
      fulfillmentStatus: "NO_PROGRESS",
      shippingAddress: (subscription.shippingAddress ?? undefined) as
        Prisma.InputJsonValue | undefined,
    })),
  });
  return tierMerch.map(({ merch }) => merch);
};

export const grantReleaseToExistingSubscribers = async (
  {
    tierId,
    trackGroupId,
  }: {
    tierId: number;
    trackGroupId: number;
  },
  tx: PrismaTransactionClient = prisma
) => {
  const subscriptions = await tx.profileUserSubscription.findMany({
    where: { profileSubscriptionTierId: tierId },
    select: { userId: true },
  });

  const granted = await tx.userTrackGroupPurchase.createManyAndReturn({
    data: subscriptions.map((subscription) => ({
      userId: subscription.userId,
      trackGroupId,
      proGratis: true,
    })),
    skipDuplicates: true,
    select: { userId: true },
  });

  await removeOwnedFromWishlist(
    granted.map((purchase) => purchase.userId),
    { trackGroupIds: [trackGroupId] },
    tx
  );

  return granted;
};
