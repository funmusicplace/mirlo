import { addSizesToStoredImage } from "../utils/artist";
import { storedImageFileUrl } from "../utils/images";
import {
  ReleaseArtistRow,
  resolveReleaseArtists,
  serializeTrackGroupArtists,
} from "../utils/releaseArtists";
import { getCachedDefaultCurrency } from "../utils/settings";

import {
  omitPrivateProfileFields,
  renameProfileIdToArtistId,
  Serialized,
} from "./utils";

type AvatarImage = {
  url: string[];
  keyPrefix: string | null;
  profileId?: number | null;
};

/**
 * Emit artist* wire shape for a notification row (with nested relations).
 * Callers that need trackGroup.purchase should attach it before serializing.
 */
export const serializeNotification = <T extends object>(
  n: T
): Serialized<T> => {
  const {
    profileId,
    profile,
    subscription,
    post,
    trackGroup,
    relatedUser,
    ...rest
  } = n as T & {
    profileId?: number | null;
    profile?: object | null;
    subscription?: {
      profileSubscriptionTierId?: number;
      profileSubscriptionTier?: {
        profileId?: number;
        profile?: object | null;
      } | null;
    } | null;
    post?: {
      profileId?: number | null;
      profile?: {
        avatar?: AvatarImage | null;
      } | null;
      featuredImage?: {
        id: string;
        url: string[];
        keyPrefix: string | null;
      } | null;
    } | null;
    trackGroup?: {
      profileId?: number | null;
      profile?: {
        id?: number;
        name?: string | null;
        urlSlug?: string | null;
        user?: { currency?: string | null } | null;
      } | null;
      cover?: { url: string[]; keyPrefix: string | null } | null;
      purchase?: unknown;
      trackGroupArtists: ReleaseArtistRow[];
    } | null;
    relatedUser?: {
      profiles?: {
        avatar?: AvatarImage | null;
      }[];
    } | null;
  };

  const {
    profileSubscriptionTierId,
    profileSubscriptionTier,
    ...subscriptionRest
  } = subscription ?? {};

  const remapAvatar = (avatar: AvatarImage | null | undefined) =>
    renameProfileIdToArtistId(addSizesToStoredImage(avatar));

  return {
    ...rest,
    artistId: profileId ?? undefined,
    artist:
      profile && typeof profile === "object"
        ? omitPrivateProfileFields(profile)
        : profile,
    subscription: subscription
      ? {
          ...subscriptionRest,
          artistSubscriptionTierId: profileSubscriptionTierId,
          artistSubscriptionTier: profileSubscriptionTier
            ? (() => {
                const {
                  profileId: tierProfileId,
                  profile: tierProfile,
                  ...tierRest
                } = profileSubscriptionTier;
                return {
                  ...tierRest,
                  artistId: tierProfileId,
                  artist:
                    tierProfile && typeof tierProfile === "object"
                      ? omitPrivateProfileFields(tierProfile)
                      : tierProfile,
                };
              })()
            : null,
        }
      : null,
    trackGroup: trackGroup
      ? (() => {
          const {
            profileId: tgProfileId,
            profile: tgProfile,
            ...tgRest
          } = trackGroup;
          return {
            ...tgRest,
            ...resolveReleaseArtists(trackGroup.trackGroupArtists, tgProfile),
            trackGroupArtists: serializeTrackGroupArtists(
              trackGroup.trackGroupArtists
            ),
            artistId: tgProfileId,
            artist: tgProfile ? omitPrivateProfileFields(tgProfile) : tgProfile,
            currency: tgProfile?.user?.currency ?? getCachedDefaultCurrency(),
            cover: addSizesToStoredImage(trackGroup.cover),
          };
        })()
      : null,
    post: post
      ? (() => {
          const {
            profileId: postProfileId,
            profile: postProfile,
            ...postRest
          } = post;
          return {
            ...postRest,
            artistId: postProfileId,
            artist: postProfile
              ? (() => {
                  const { avatar, ...profileRest } = postProfile;
                  return {
                    ...omitPrivateProfileFields(profileRest),
                    avatar: remapAvatar(avatar),
                  };
                })()
              : null,
            featuredImage: post.featuredImage
              ? {
                  ...post.featuredImage,
                  src: storedImageFileUrl(post.featuredImage),
                }
              : null,
          };
        })()
      : null,
    relatedUser: relatedUser
      ? (() => {
          const { profiles, ...relatedRest } = relatedUser;
          return {
            ...relatedRest,
            artists: (profiles ?? []).map((profile) => {
              const { avatar, ...profileRest } = profile;
              return {
                ...omitPrivateProfileFields(profileRest),
                avatar: remapAvatar(avatar),
              };
            }),
          };
        })()
      : null,
  } as Serialized<T>;
};
