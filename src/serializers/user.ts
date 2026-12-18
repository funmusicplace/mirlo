import { addSizesToStoredImage } from "../utils/artist";
import { UserSelectPayload } from "../utils/user";

import { serializeProfileUserSubscription } from "./profileUserSubscription";
import { omitPrivateProfileFields, Serialized } from "./utils";

type ProfileUserSubscription =
  UserSelectPayload["profileUserSubscriptions"][number];

/**
 * Serialize a user for outbound responses. Always remaps `profiles` →
 * `artists` when present; nested subscriptions are enriched when included
 * on the payload.
 */
export const serializeUser = <T extends object>(user: T): Serialized<T> => {
  const { profiles, profileUserSubscriptions, ...rest } = user as T & {
    profiles?: object[];
    profileUserSubscriptions?: ProfileUserSubscription[];
  };

  return {
    ...rest,
    ...(profiles !== undefined
      ? { artists: profiles.map(omitPrivateProfileFields) }
      : {}),
    ...(profileUserSubscriptions !== undefined
      ? {
          artistUserSubscriptions: profileUserSubscriptions.map(
            ({ stripeSubscriptionKey, ...aus }) => {
              const remapped = serializeProfileUserSubscription(aus);
              return {
                ...remapped,
                isPaid: !!stripeSubscriptionKey,
                artistSubscriptionTier: {
                  ...remapped.artistSubscriptionTier,
                  artist: {
                    ...remapped.artistSubscriptionTier.artist,
                    avatar: addSizesToStoredImage(
                      remapped.artistSubscriptionTier.artist.avatar
                    ),
                  },
                },
              };
            }
          ),
        }
      : {}),
  } as Serialized<T>;
};
