import prisma from "@mirlo/prisma";
import { Prisma } from "@mirlo/prisma/client";

import { whereForVisibleProfile } from "./artist";
import { merchImagesInclude } from "./merch";
import { trackGroupArtistsInclude } from "./releaseArtists";
import {
  subscriptionTierReleasesCount,
  whereForVisibleTrackGroup,
} from "./trackGroup";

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
  trackGroup: { trackGroup: whereForVisibleTrackGroup() },
  track: {
    track: { deletedAt: null, trackGroup: whereForVisibleTrackGroup() },
  },
  merch: {
    merch: {
      isPublic: true,
      deletedAt: null,
      profile: whereForVisibleProfile(),
    },
  },
} satisfies Record<WishlistType, Prisma.UserWishlistItemWhereInput>;

const rowTypesForType: Record<WishlistType, readonly WishlistType[]> = {
  trackGroup: ["trackGroup"],
  track: ["track", "trackGroup"],
  merch: ["merch"],
};

export const whereForWishlistItems = (
  userId: number,
  type?: WishlistType
): Prisma.UserWishlistItemWhereInput => ({
  userId,
  OR: (type ? rowTypesForType[type] : wishlistTypes).map(
    (t) => visibleWishlistItems[t]
  ),
});

export const isOfWishlistType = (
  item: WishlistItemWithTarget,
  type?: WishlistType
) => type !== "track" || !!item.track || item.trackGroup?.tracks.length === 1;

const profileWithCurrencyInclude = {
  include: { user: { select: { currency: true } } },
} as const;

export const wishlistItemInclude = {
  trackGroup: {
    include: {
      trackGroupArtists: trackGroupArtistsInclude,
      profile: profileWithCurrencyInclude,
      paymentToUser: { select: { currency: true } },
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
          profile: profileWithCurrencyInclude,
          paymentToUser: { select: { currency: true } },
          cover: true,
        },
      },
    },
  },
  merch: {
    include: {
      profile: profileWithCurrencyInclude,
      images: merchImagesInclude,
    },
  },
} satisfies Prisma.UserWishlistItemInclude;

export type WishlistItemWithTarget = Prisma.UserWishlistItemGetPayload<{
  include: typeof wishlistItemInclude;
}>;
