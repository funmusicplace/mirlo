import { addSizesToStoredImage } from "../utils/artist";
import { FundraiserImageWithImage } from "../utils/fundraiser";
import { payeePaymentsField } from "../utils/payments/payee";
import {
  WithPaymentFlags,
  withoutPaymentAccounts,
} from "../utils/payments/paymentAccount";
import { resolveFundraiserDescription } from "../utils/postContent";
import { ReleaseArtistRow } from "../utils/releaseArtists";
import { videoEmbedUrl } from "../utils/videoEmbed";

import { processSingleTrackGroup } from "./trackGroup";
import {
  omitPrivateProfileFields,
  renameProfileIdToArtistId,
  Serialized,
} from "./utils";

type FullTrackGroup = Parameters<typeof processSingleTrackGroup>[0];

export const serializeFundraiserImage = (
  fundraiserImage: FundraiserImageWithImage
) => ({
  ...addSizesToStoredImage(fundraiserImage.image),
  id: fundraiserImage.id,
  fundraiserId: fundraiserImage.fundraiserId,
  imageId: fundraiserImage.imageId,
  position: fundraiserImage.position,
});

const serializeFundraiserArtist = (profile: object) => {
  const { avatar, user, paymentToUser, ...rest } = profile as {
    avatar?: Parameters<typeof addSizesToStoredImage>[0];
    user?: WithPaymentFlags;
    paymentToUser?: WithPaymentFlags;
    paymentToUserId?: number | null;
  };
  return {
    ...omitPrivateProfileFields(rest),
    ...payeePaymentsField({ ...rest, user, paymentToUser }),
    ...(user !== undefined ? { user: withoutPaymentAccounts(user) } : {}),
    ...(paymentToUser !== undefined
      ? { paymentToUser: withoutPaymentAccounts(paymentToUser) }
      : {}),
    ...(avatar !== undefined ? { avatar: addSizesToStoredImage(avatar) } : {}),
  };
};

export const serializeFundraiser = <
  T extends {
    id: number;
    trackGroups?:
      | {
          trackGroupArtists: ReleaseArtistRow[];
          profile: { name: string; urlSlug: string };
        }[]
      | null;
  },
>(
  fundraiser: T
): Serialized<T> => {
  const { trackGroups, images, profile, ...rest } = fundraiser as T & {
    profile?: object | null;
    trackGroups?: (Partial<FullTrackGroup> & {
      profile?: FullTrackGroup["profile"];
    })[];
    images?: FundraiserImageWithImage[];
    videoUrl?: string | null;
  };
  return {
    ...renameProfileIdToArtistId(
      resolveFundraiserDescription(rest as { description?: string | null })
    ),
    ...("videoUrl" in rest
      ? { videoEmbedUrl: videoEmbedUrl(rest.videoUrl) }
      : {}),
    ...(images !== undefined
      ? { images: images.map(serializeFundraiserImage) }
      : {}),
    ...(profile ? { artist: serializeFundraiserArtist(profile) } : {}),
    ...(trackGroups !== undefined
      ? {
          trackGroups: trackGroups.map((trackGroup) =>
            processSingleTrackGroup(trackGroup as FullTrackGroup)
          ),
        }
      : {}),
  } as Serialized<T>;
};

export const serializeFundraiserPledge = <
  T extends {
    id: number;
    fundraiser?: Parameters<typeof serializeFundraiser>[0] | null;
  },
>(
  pledge: T
): Serialized<T> => {
  const { fundraiser, ...rest } = pledge;
  return {
    ...rest,
    ...(fundraiser !== undefined
      ? {
          fundraiser: fundraiser ? serializeFundraiser(fundraiser) : fundraiser,
        }
      : {}),
  } as Serialized<T>;
};
