import { Image } from "@mirlo/prisma/client";

import { addSizesToStoredImage } from "../utils/artist";
import {
  ReleaseArtistRow,
  releaseArtistsWhenLoaded,
  serializeTrackGroupArtists,
} from "../utils/releaseArtists";
import { getCachedDefaultCurrency } from "../utils/settings";
import { isTrackPlayableNested } from "../utils/trackPlayability";

import { isSubscriberExclusive } from "./trackGroup";
import { omitPrivateProfileFields, Serialized } from "./utils";

/**
 * Enrich a subscription tier and emit artist* wire shape.
 */
export const serializeProfileSubscriptionTier = <T extends object>(
  tier: T,
  options?: { loggedInUserId?: number }
): Serialized<T> => {
  const {
    profileId,
    profile: _profile,
    images,
    releases,
    ...rest
  } = tier as T & {
    profileId?: number;
    profile?: object | null;
    images?: { image: Image }[];
    releases?: {
      trackGroup?: {
        profileId?: number;
        profile?: {
          id?: number;
          name?: string | null;
          urlSlug?: string | null;
          user?: { currency?: string } | null;
        } | null;
        paymentToUser?: { currency?: string } | null;
        trackGroupArtists?: ReleaseArtistRow[];
        cover?: Image | null;
        isGettable?: boolean;
        _count?: { subscriptionTierReleases?: number };
        tracks?: { id: number; order?: number | null; isPreview?: boolean }[];
        userTrackGroupPurchases?: { userId: number }[];
      } | null;
    }[];
  };

  return {
    ...rest,
    artistId: profileId,
    images: images?.map((img) => ({
      ...img,
      image: addSizesToStoredImage(img.image),
    })),
    releases: releases?.map((rel) => {
      const {
        profileId: tgPid,
        profile: tgProf,
        paymentToUser,
        _count,
        userTrackGroupPurchases,
        ...tgRest
      } = rel.trackGroup ?? {};
      return {
        ...rel,
        trackGroup: {
          ...tgRest,
          ...releaseArtistsWhenLoaded(rel.trackGroup ?? {}, tgProf),
          trackGroupArtists: serializeTrackGroupArtists(
            rel.trackGroup?.trackGroupArtists
          ),
          currency:
            paymentToUser?.currency ??
            tgProf?.user?.currency ??
            getCachedDefaultCurrency(),
          tracks: rel.trackGroup?.tracks?.map((track) => ({
            ...track,
            isPlayable: isTrackPlayableNested({
              isPreview: track.isPreview,
              trackGroupPurchases: userTrackGroupPurchases,
              userId: options?.loggedInUserId,
            }),
          })),
          isIncludedInSubscription: true,
          isSubscriberExclusive: isSubscriberExclusive(rel.trackGroup ?? {}),
          artistId: tgPid ?? tgProf?.id,
          artist:
            tgProf && typeof tgProf === "object"
              ? omitPrivateProfileFields(tgProf)
              : tgProf,
          cover: addSizesToStoredImage(rel.trackGroup?.cover),
        },
      };
    }),
  } as Serialized<T>;
};
