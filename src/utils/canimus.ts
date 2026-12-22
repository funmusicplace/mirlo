import { Prisma } from "@mirlo/prisma/client";

import { federatedProfile, whereForVisibleProfile } from "./artist";
import { stripeAccountSelect } from "./payments/paymentAccount";
import { trackGroupArtistsInclude } from "./releaseArtists";
import { whereForPublishedTrackGroups } from "./trackGroup";

export const whereForListedProfile = (
  fullCatalog: boolean
): Prisma.ProfileWhereInput => ({
  ...whereForVisibleProfile(),
  ...(fullCatalog ? {} : federatedProfile),
});

export const listedTracks: Prisma.TrackWhereInput = {
  deletedAt: null,
  audio: {
    uploadState: "SUCCESS",
  },
};

export const whereForListedTrackGroups = (): Prisma.TrackGroupWhereInput => ({
  ...whereForPublishedTrackGroups(),
  // only if they have some track
  tracks: {
    some: listedTracks,
  },
});

export const listedTrackGroupInclude = {
  trackGroupArtists: trackGroupArtistsInclude,
  cover: true,
  tracks: {
    where: listedTracks,
    include: {
      audio: { select: { duration: true } },
    },
    orderBy: { order: "asc" },
  },
} satisfies Prisma.TrackGroupInclude;

export const profilePayeeInclude = {
  user: { select: stripeAccountSelect },
  paymentToUser: { select: stripeAccountSelect },
} satisfies Prisma.ProfileInclude;

export const listedProfileInclude = () =>
  ({
    trackGroups: {
      where: whereForListedTrackGroups(),
      include: listedTrackGroupInclude,
      orderBy: { orderIndex: "asc" },
    },
    avatar: true,
    ...profilePayeeInclude,
  }) satisfies Prisma.ProfileInclude;
