import {
  Profile,
  ProfileSubscriptionTier,
  Image,
  Merch,
  MerchImage,
  Post,
  Track,
  TrackGroup,
} from "@mirlo/prisma/client";

import { apActorUrl } from "../activityPub/utils";
import { addSizesToStoredImage } from "../utils/artist";
import { storedImageVariantUrl } from "../utils/images";
import { resolvePayee } from "../utils/payments/payee";
import { ContentImage } from "../utils/postContent";
import {
  joinArtistNames,
  ReleaseArtistRow,
  resolveReleaseArtists,
} from "../utils/releaseArtists";

import { LocalArtistLabel, serializeArtistLabel } from "./artistLabel";
import { serializeMerch } from "./merch";
import { serializePost } from "./post";
import { serializeProfileSubscriptionTier } from "./profileSubscriptionTier";
import {
  processSingleTrackGroup,
  canimusFeedLink,
  chorusFeedLink,
  serializeSingleTrackGroupIntoCanimus,
  serializeSingleTrackGroupIntoChorus,
  LocalTrackGroup,
} from "./trackGroup";
import {
  omitPrivateProfileFields,
  renameProfileIdToArtistId,
  Serialized,
} from "./utils";

export interface LocalProfile extends Profile {
  artistLabels?: LocalArtistLabel[];
  posts?: (Post & { images: ContentImage[] })[];
  background?: Image | null;
  avatar?: Image | null;
  trackGroups?: LocalTrackGroup[] | null;
  merch?: (Merch & { images?: MerchImage[] })[];
  subscriptionTiers?: (ProfileSubscriptionTier & {
    images?: { image: Image }[];
    releases?: { trackGroup: { cover?: Image | null } }[];
  })[];
  paymentToUser?: {
    stripeAccountId?: string | null;
  } | null;
  user?: {
    stripeAccountId?: string | null;
    currency?: string | null;
    artistLabels?: {
      artist: Profile & {
        avatar?: Image | null;
        background?: Image | null;
        trackGroups?: (TrackGroup & {
          trackGroupArtists: ReleaseArtistRow[];
          cover?: Image | null;
          tracks?: Track[];
        })[];
      };
    }[];
    [key: string]: unknown;
  } | null;
}

export const serializeProfile = <T extends LocalProfile>(
  profile: T,
  userId?: number,
  canSeeSupporterContent?: boolean
): Serialized<T> & { apActorUrl?: string } => {
  return {
    ...omitPrivateProfileFields(profile),
    ...("apIdentifier" in profile ? { apActorUrl: apActorUrl(profile) } : {}),
    artistLabels: profile.artistLabels?.map((al) =>
      serializeArtistLabel(
        al as LocalArtistLabel,
        userId,
        canSeeSupporterContent
      )
    ),
    posts: profile?.posts?.map((p) =>
      serializePost(p, undefined, undefined, canSeeSupporterContent)
    ),
    merch: profile?.merch?.map((m) =>
      serializeMerch(m, {
        fallbackCurrency: profile?.user?.currency ?? undefined,
      })
    ),
    background: renameProfileIdToArtistId(
      addSizesToStoredImage(profile?.background)
    ),
    avatar: renameProfileIdToArtistId(addSizesToStoredImage(profile?.avatar)),
    trackGroups: profile?.trackGroups?.map((tg) =>
      processSingleTrackGroup(
        {
          ...tg,
          profile: {
            id: profile.id,
            name: profile.name,
            urlSlug: profile.urlSlug,
            ...tg.profile,
            user: { currency: profile.user?.currency },
          },
        },
        { loggedInUserId: userId }
      )
    ),
    subscriptionTiers: profile.subscriptionTiers?.map((tier) =>
      serializeProfileSubscriptionTier(tier, { loggedInUserId: userId })
    ),
    user: profile.user
      ? {
          ...profile.user,
          artistLabels: profile.user.artistLabels?.map((al) => {
            const { artist: labelProfile, ...rest } = al;
            return {
              ...rest,
              artist: labelProfile
                ? {
                    ...omitPrivateProfileFields(labelProfile),
                    avatar: renameProfileIdToArtistId(
                      addSizesToStoredImage(labelProfile.avatar)
                    ),
                    background: renameProfileIdToArtistId(
                      addSizesToStoredImage(labelProfile.background)
                    ),
                    trackGroups: labelProfile.trackGroups?.map((tg) =>
                      processSingleTrackGroup(
                        {
                          ...tg,
                          profile: labelProfile,
                        },
                        { loggedInUserId: userId }
                      )
                    ),
                  }
                : undefined,
            };
          }),
        }
      : profile.user,
  } as Serialized<T> & { apActorUrl?: string };
};

// CANIMUS SERIALIZERS

export const canimusArtistUrl = (artist: { urlSlug: string }) =>
  new URL(artist.urlSlug, String(process.env.API_DOMAIN)).href;

const canimusSupportsPayment = (artist: LocalProfile) =>
  Boolean(
    resolvePayee({
      profile: { user: artist.user, paymentToUser: artist.paymentToUser },
    })?.stripeAccountId
  );

export const serializeSingleArtistTrackGroupIntoCanimus = (
  trackGroup: LocalTrackGroup,
  artist: LocalProfile,
  instanceName: string
) =>
  serializeSingleTrackGroupIntoCanimus(
    trackGroup,
    canimusArtistUrl(artist),
    joinArtistNames(
      resolveReleaseArtists(trackGroup.trackGroupArtists, artist).releaseArtists
    ),
    canimusSupportsPayment(artist),
    instanceName
  );

export const serializeSingleArtistIntoCanimus = (
  artist: LocalProfile,
  instanceName: string
) => {
  const artistUrl = canimusArtistUrl(artist);
  const avatarUrl = storedImageVariantUrl(artist.avatar, 600);
  const artistLinks = artist.linksJson.map((link: any) => ({
    name: link.linkLabel,
    href: link.url,
    type: link.linkType,
    rel: "me",
  }));
  artistLinks.push(canimusFeedLink(`v1/artists/${artist.id}/canimus.json`));
  if (canimusSupportsPayment(artist)) {
    artistLinks.unshift({
      name: "Support",
      href: new URL("support", `${artistUrl}/`).href,
      type: "Support",
      rel: "support",
    });
  }

  return {
    type: "artist",
    name: artist.name,
    url: artistUrl,
    uid: String(artist.id),
    images: {
      cover: avatarUrl
        ? {
            src: avatarUrl,
            alt: null,
            width: 600,
            height: 600,
          }
        : undefined,
    },
    summary: artist.shortDescription,
    description: artist.bio,
    links: artistLinks,
    updated_date: artist.updatedAt?.toISOString().split("T")[0],
    children: artist.trackGroups?.map((trackGroup) =>
      serializeSingleArtistTrackGroupIntoCanimus(
        trackGroup,
        artist,
        instanceName
      )
    ),
  };
};

export const serializeSingleDeletedArtistIntoCanimus = (
  artist: LocalProfile
) => {
  return {
    type: "artist",
    name: artist.name,
    url: canimusArtistUrl(artist),
    uid: String(artist.id),
  };
};

// CHORUS SERIALIZERS

export const chorusArtistUrl = (artist: { urlSlug: string }) =>
  new URL(artist.urlSlug, String(process.env.API_DOMAIN)).href;

const chorusSupportsPayment = (artist: LocalProfile) =>
  Boolean(
    resolvePayee({
      profile: { user: artist.user, paymentToUser: artist.paymentToUser },
    })?.stripeAccountId
  );

export const serializeSingleArtistTrackGroupIntoChorus = (
  trackGroup: LocalTrackGroup,
  artist: LocalProfile,
  instanceName: string
) =>
  serializeSingleTrackGroupIntoChorus(
    trackGroup,
    chorusArtistUrl(artist),
    joinArtistNames(
      resolveReleaseArtists(trackGroup.trackGroupArtists, artist).releaseArtists
    ),
    chorusSupportsPayment(artist),
    instanceName
  );

export const serializeSingleArtistIntoChorus = (
  artist: LocalProfile,
  instanceName: string
) => {
  const artistUrl = chorusArtistUrl(artist);
  const avatarUrl = storedImageVariantUrl(artist.avatar, 600);
  const artistLinks = artist.linksJson.map((link: any) => ({
    name: link.linkLabel,
    href: link.url,
    contentType: link.linkType,
    rel: "me",
  }));
  artistLinks.push(chorusFeedLink(`v1/artists/${artist.id}/chorus.json`));
  if (chorusSupportsPayment(artist)) {
    artistLinks.unshift({
      name: "Support",
      href: new URL("support", `${artistUrl}/`).href,
      contentType: "Support",
      rel: "support",
    });
  }

  return {
    $type: "artist",
    $id: String(artist.id),
    // $lang:
    url: artistUrl,
    name: artist.name,
    lastModified: artist.updatedAt?.toISOString().split("T")[0],
    images: {
      cover: avatarUrl
        ? [
            {
              src: avatarUrl,
              alt: null,
              width: 600,
              height: 600,
            },
          ]
        : undefined,
    },
    summary: artist.shortDescription,
    description: artist.bio,
    // related:
    // tags:
    links: artistLinks,
    $items: artist.trackGroups?.map((trackGroup) =>
      serializeSingleArtistTrackGroupIntoChorus(
        trackGroup,
        artist,
        instanceName
      )
    ),
  };
};

export const serializeSingleDeletedArtistIntoChorus = (
  artist: LocalProfile
) => {
  return {
    type: "artist",
    name: artist.name,
    url: chorusArtistUrl(artist),
    uid: String(artist.id),
  };
};
