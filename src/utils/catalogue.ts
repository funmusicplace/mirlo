import prisma from "@mirlo/prisma";
import { Prisma } from "@mirlo/prisma/client";

import { trackGroupArtistsInclude } from "./releaseArtists";

const cataloguePurchasableWhere = (profile: {
  id: number;
  userId: number;
}): Prisma.TrackGroupWhereInput => ({
  profileId: profile.id,
  OR: [{ paymentToUserId: null }, { paymentToUserId: profile.userId }],
  releaseDate: { lte: new Date() },
  isHiddenTrackGroupForSongDrafts: false,
  publishedAt: { lte: new Date() },
  isGettable: true,
  adminEnabled: true,
  isPublic: true,
});

export const countCataloguePurchasableTrackGroups = async (profile: {
  id: number;
  userId: number;
}) => {
  return prisma.trackGroup.count({ where: cataloguePurchasableWhere(profile) });
};

export const findCataloguePurchasableTrackGroups = async (profile: {
  id: number;
  userId: number;
}) => {
  return prisma.trackGroup.findMany({
    where: cataloguePurchasableWhere(profile),
    include: {
      profile: true,
      trackGroupArtists: trackGroupArtistsInclude,
    },
  });
};

export const calculateCatalogueFloorPrice = async (profile: {
  id: number;
  userId: number;
  purchaseEntireCatalogMinPrice: number;
  purchaseEntireCatalogPercentage: number | null;
  purchaseEntireCatalogEnabled?: boolean;
}) => {
  if (profile.purchaseEntireCatalogEnabled === false) {
    return 0;
  }

  const trackGroups = await findCataloguePurchasableTrackGroups(profile);
  const total = trackGroups.reduce((sum, tg) => sum + (tg.minPrice ?? 0), 0);

  if (profile.purchaseEntireCatalogPercentage != null) {
    return Math.round((profile.purchaseEntireCatalogPercentage / 100) * total);
  }

  if (!profile.purchaseEntireCatalogMinPrice) {
    return total;
  }

  return profile.purchaseEntireCatalogMinPrice;
};
