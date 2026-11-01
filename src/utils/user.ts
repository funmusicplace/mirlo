import prisma, { SafeUser } from "@mirlo/prisma";
import { Prisma, User } from "@mirlo/prisma/client";
import { v4 as uuid } from "uuid";

import { revokeAllConnectedApps } from "../auth/oidc/grants";
import logger from "../logger";
import { serializeUser } from "../serializers/user";

import {
  deleteProfile,
  deleteStripeSubscriptions,
  getEditableProfileIds,
} from "./artist";
import countries from "./country-codes-currencies";
import { trackGroupArtistsInclude } from "./releaseArtists";
import { deleteSubsonicCredential } from "./subsonicCredentials";

export const userSelect = {
  email: true,
  accountingEmail: true,
  id: true,
  name: true,
  profiles: true,
  isAdmin: true,
  currency: true,
  language: true,
  wishlist: true,
  urlSlug: true,
  featureFlags: true,
  properties: true,
  isLabelAccount: true,
  combineSubscriptionEmails: true,
  canCreateArtists: true,
  trackFavorites: {
    include: {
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
    },
  },
  merchPurchase: true,
  userTrackGroupPurchases: {
    select: {
      trackGroupId: true,
    },
  },
  pledges: {
    where: {
      cancelledAt: null,
    },
    select: {
      amount: true,
      fundraiserId: true,
    },
  },
  userTrackPurchases: {
    select: {
      trackId: true,
    },
  },
  profileUserSubscriptions: {
    where: {
      deletedAt: null,
    },
    select: {
      profileSubscriptionTier: {
        include: {
          profile: {
            include: {
              avatar: true,
              user: { select: { currency: true } },
            },
          },
        },
      },
      id: true,
      userId: true,
      amount: true,
      deleteReason: true,
      nextBillingDate: true,
      expiresAt: true,
      shippingAddress: true,
      stripeSubscriptionKey: true,
      receiveEmail: true,
      profileSubscriptionTierId: true,
      profileUserSubscriptionCharges: {
        orderBy: {
          createdAt: "desc",
        },
        take: 1,
        select: {
          id: true,
          transaction: {
            select: {
              paymentStatus: true,
            },
          },
        },
      },
    },
  },
} as const satisfies Prisma.UserSelect;

export type UserSelectPayload = Prisma.UserGetPayload<{
  select: typeof userSelect;
}>;

export const serializeLoggedInUser = async (user: UserSelectPayload) => ({
  ...serializeUser(user),
  editableArtistIds: await getEditableProfileIds(user.id),
});

export const anonymiseDeletedUser = async (userId: number) => {
  const scrambledEmail = `${uuid()}@deleted`;
  await prisma.user.update({
    where: { id: userId },
    data: {
      name: null,
      email: scrambledEmail,
      accountingEmail: null,
      pendingEmail: null,
      pendingEmailToken: null,
      pendingEmailExpiration: null,
      emailBounceReason: null,
      stripeCustomerId: null,
      stripeAccountId: null,
    },
  });
};

export const deleteUser = async (userId: number) => {
  const userArtists = await prisma.profile.findMany({
    where: { userId: Number(userId) },
  });

  await Promise.all(
    userArtists.map((artist) => deleteProfile(Number(userId), artist.id))
  );

  await deleteStripeSubscriptions({ userId });

  await prisma.profileUserSubscription.deleteMany({
    where: {
      userId: userId,
    },
  });

  await prisma.profileManager.deleteMany({ where: { userId } });

  await revokeAllConnectedApps(userId);
  await deleteSubsonicCredential(userId);
  await anonymiseDeletedUser(userId);
  await prisma.user.delete({ where: { id: userId } });
};

export const cleanUpDeletedUsers = async () => {
  const candidates = await prisma.user.findMany({
    where: {
      deletedAt: { not: null },
    },
  });

  for (const candidate of candidates) {
    if (!candidate.email.endsWith("@deleted")) {
      await anonymiseDeletedUser(candidate.id);
    }
  }
};

export const findUserIdForURLSlug = async (id: string) => {
  if (Number.isNaN(Number(id))) {
    const user = await prisma.user.findFirst({
      where: {
        urlSlug: { equals: id, mode: "insensitive" },
      },
    });
    id = `${user?.id ?? id}`;
  }
  if (Number.isNaN(Number(id))) {
    return undefined;
  }
  return Number(id);
};

export const getUserCurrencyString = async (userId: number) => {
  const userForCurrency = await prisma.user.findFirst({
    where: { id: userId },
    select: {
      currency: true,
    },
  });

  const currencyString = userForCurrency?.currency ?? "usd";

  return currencyString;
};

export const getUserCountry = async (userId: number) => {
  const currencyString = await getUserCurrencyString(userId);
  const country = countries.find(
    (country) => country.currencyCode.toLowerCase() === currencyString
  );
  return country;
};

export const findOrCreateUserBasedOnEmail = async (
  userEmail: string,
  userId?: string | number,
  /** Optional self-chosen display name. Only set when the user has none — never overwrites an existing name. */
  name?: string
) => {
  let newUser = false;
  let user:
    | (SafeUser & Pick<User, "emailConfirmationToken">)
    | undefined
    | null;
  const trimmedName = name?.trim() || undefined;
  userEmail = userEmail?.trim().toLowerCase();

  if (!userId && !userEmail) {
    // Neither identifier resolved — callers (webhook handlers) go on to
    // register a purchase against `Number(actualUserId)` (NaN) if this
    // returns silently, which throws deep in a Prisma call well after the
    // Stripe charge has already gone through. Fail loudly here instead.
    throw new Error(
      "findOrCreateUserBasedOnEmail: neither userId nor userEmail was provided"
    );
  }

  if (!userId && userEmail) {
    newUser = true; // If this is true the user wasn't logged in when making the purchase
    user = await prisma.user.findFirst({
      where: {
        email: userEmail,
      },
      omit: { emailConfirmationToken: false },
    });
    if (!user) {
      logger.info(`Creating a new user for ${userEmail}`);
      user = await prisma.user.create({
        data: {
          email: userEmail,
          ...(trimmedName && { name: trimmedName }),
        },
        omit: { emailConfirmationToken: false },
      });
    }
    userId = `${user?.id}`;
  } else if (userId) {
    user = await prisma.user.findFirst({
      where: { id: Number(userId) },
      omit: { emailConfirmationToken: false },
    });
  }

  // Backfill a name for users who don't have one yet (a returning guest, or a
  // logged-in account created without a name). Never overwrite an existing name.
  if (user && trimmedName && !user.name) {
    user = await prisma.user.update({
      where: { id: user.id },
      data: { name: trimmedName },
      omit: { emailConfirmationToken: false },
    });
  }

  return { userId, newUser, user };
};

export const findUserDiscountPercentsForProfile = async (
  userId: number,
  profileId: number
) => {
  const activeSubscriptions = await prisma.profileUserSubscription.findMany({
    where: {
      userId,
      deletedAt: null,
      profileSubscriptionTier: {
        profileId: profileId,
      },
    },
    select: {
      profileSubscriptionTier: {
        select: {
          digitalDiscountPercent: true,
          merchDiscountPercent: true,
        },
      },
    },
  });

  return activeSubscriptions.map((subscription) => ({
    digitalDiscountPercent:
      subscription.profileSubscriptionTier.digitalDiscountPercent ?? 0,
    merchDiscountPercent:
      subscription.profileSubscriptionTier.merchDiscountPercent ?? 0,
  }));
};

/** @deprecated alias while commerce migrates */
export const findUserDiscountPercentsForArtist =
  findUserDiscountPercentsForProfile;

export const updateCurrencies = async (userId: number, currency: string) => {
  await prisma.user.update({
    where: {
      id: userId,
    },
    data: {
      currency,
    },
  });
};
