import prisma from "@mirlo/prisma";
import { Prisma } from "@mirlo/prisma/client";

import { whereForVisibleProfile } from "./artist";
import { merchImagesInclude } from "./merch";
import { trackGroupArtistsInclude } from "./releaseArtists";
import { subscriptionTierReleasesCount } from "./trackGroup";

export type WishlistTarget =
  { trackGroupId: number } | { trackId: number } | { merchId: string };

export const wishlistTypes = ["trackGroup", "track", "merch"] as const;
export type WishlistType = (typeof wishlistTypes)[number];

export const setWishlisted = async (
  userId: number,
  target: WishlistTarget,
  wishlisted: boolean
) => {
  if (wishlisted) {
    await prisma.userWishlistItem.createMany({
      data: [{ userId, ...target }],
      skipDuplicates: true,
    });
  } else {
    await prisma.userWishlistItem.deleteMany({ where: { userId, ...target } });
  }
};

const visibleWishlistItems = {
  trackGroup: { trackGroup: { deletedAt: null } },
  track: { track: { deletedAt: null, trackGroup: { deletedAt: null } } },
  merch: {
    merch: {
      isPublic: true,
      deletedAt: null,
      profile: whereForVisibleProfile(),
    },
  },
} satisfies Record<WishlistType, Prisma.UserWishlistItemWhereInput>;

export const whereForWishlistItems = (
  userId: number,
  type?: WishlistType
): Prisma.UserWishlistItemWhereInput => ({
  userId,
  OR: type ? [visibleWishlistItems[type]] : Object.values(visibleWishlistItems),
});

export const wishlistItemInclude = {
  trackGroup: {
    include: {
      trackGroupArtists: trackGroupArtistsInclude,
      profile: true,
      cover: true,
      _count: subscriptionTierReleasesCount,
      tracks: {
        where: { deletedAt: null },
        orderBy: { order: "asc" },
      },
    },
  },
  track: {
    include: {
      trackArtists: true,
      trackGroup: {
        include: {
          trackGroupArtists: trackGroupArtistsInclude,
          profile: true,
          cover: true,
        },
      },
    },
  },
  merch: {
    include: {
      profile: { include: { user: { select: { currency: true } } } },
      images: merchImagesInclude,
    },
  },
} satisfies Prisma.UserWishlistItemInclude;

export type WishlistItemWithTarget = Prisma.UserWishlistItemGetPayload<{
  include: typeof wishlistItemInclude;
}>;
