import prisma, { SafeUser } from "@mirlo/prisma";
import { Profile, TrackGroup, FundraiserPledge } from "@mirlo/prisma/client";
import { PrismaClientKnownRequestError } from "@prisma/client/runtime/client";
import { pick } from "lodash";

import { logger } from "../logger";
import { sendMailQueue } from "../queues/send-mail-queue";
import { serializeProfile } from "../serializers/artist";
import { processSingleTrackGroup } from "../serializers/trackGroup";
import { serializeUserTransaction } from "../serializers/userTransaction";
import { withPrivateProperties } from "../serializers/utils";

import { subscribeUserToProfile } from "./artist";
import { sendBasecampAMessage } from "./basecamp";
import { findCataloguePurchasableTrackGroups } from "./catalogue";
import { fundraiserPageUrl } from "./clientUrl";
import { getClient } from "./getClient";
import { decrementMerchStock } from "./merch";
import {
  CompletedPayment,
  withPlatformCurrency,
} from "./payments/completedPayment";
import { resolvePayee } from "./payments/payee";
import type { ResolvedItem } from "./payments/purchase";
import { calculateAppFee } from "./processingPayments";
import { trackGroupArtistsInclude } from "./releaseArtists";
import { numberSale } from "./saleNumber";
import { getDefaultCurrency } from "./settings";
import { hasSubscriptionTiers } from "./subscriptionTier";
import { registerPurchase, registerTrackPurchase } from "./trackGroup";
import { removeOwnedFromWishlist } from "./wishlistOwned";

export const recordCompletedTransaction = async (
  userId: number | null,
  payment?: CompletedPayment
) =>
  prisma.userTransaction.create({
    data: {
      userId,
      amount: payment?.amount ?? 0,
      currency: payment?.currency ?? (await getDefaultCurrency()),
      platformCut: payment?.platformCut ?? 0,
      stripeCut: payment?.processorFee ?? 0,
      stripeId: payment?.id ?? null,
      ...withPlatformCurrency(payment?.platformCurrencyValue),
      paymentStatus: "COMPLETED",
      discountPercent: payment?.metadata.discountPercent
        ? Number(payment.metadata.discountPercent)
        : undefined,
    },
  });

export type AlbumPurchaseEmailType = {
  trackGroup: {
    title: string;
    id: number;
    artist: {
      name: string;
      id: number;
      properties?: { emails?: { purchase?: string } };
    };
  };
  purchase: {
    id: number;
    singleDownloadToken: string;
    transaction?: {
      amount: number;
      currency: string;
    };
  };
  isBeforeReleaseDate: boolean;
  token: string;
  email: string;
  client: string;
  host: string;
  hasSubscriptionTiers?: boolean;
};

export const purchaseForAlbumPurchaseEmail = (purchase: {
  trackGroupId: number;
  singleDownloadToken: string | null;
  transaction?: { amount: number; currency: string } | null;
}): AlbumPurchaseEmailType["purchase"] => ({
  id: purchase.trackGroupId,
  singleDownloadToken: purchase.singleDownloadToken ?? "",
  transaction: purchase.transaction
    ? {
        amount: purchase.transaction.amount,
        currency: purchase.transaction.currency,
      }
    : undefined,
});

export type TrackPurchaseEmailType = {
  track: {
    title: string;
    id: number;
    trackGroup: TrackGroup;
  };
  purchase: {
    singleDownloadToken: string;
    transaction?: {
      amount: number;
      currency: string;
    };
  };
  token: string;
  email: string;
  client: string;
  host: string;
};

export type TrackPurchaseArtistNotificationEmailType = {
  track: {
    title: string;
    id: number;
    trackGroup: TrackGroup;
  };
  purchase: {
    singleDownloadToken: string;
    transaction?: {
      amount: number;
      currency: string;
    };
  };
  pricePaid: number;
  platformCut: number;
  email: string;
};

export type AlbumPurchaseArtistNotificationEmailType = {
  trackGroup: {
    title: string;
    id: number;
    artist: { name: string; id: number; user: { name: string } };
  };
  purchase: {
    singleDownloadToken: string;
    transaction?: {
      amount: number;
      id: string;
      currency: string;
      stripeCut: number;
      platformCut: number;
    };
  };
  email: string;
};

type PurchaseTransaction = {
  userId: number;
  user: {
    name: string;
    email: string;
  };
  trackGroupPurchases?: {
    trackGroup: {
      title: string;
      id: number;
      urlSlug: string;
      artist: { name: string; urlSlug: string };
    };
  }[];
  trackPurchases?: {
    track: {
      trackGroup: {
        title: string;
        id: number;
        artist?: { name: string; urlSlug: string };
      };
      title: string;
      id: number;
    };
  }[];
  merchPurchases?: {
    merchId: string;
    options: { name: string }[];
    merch: { title: string; id: string; artist?: { name: string } };
    quantity: number;
  }[];
  tips?: {
    artist: { name: string; id: number };
  }[];
  amount: number;
  currency: string;
  id: string;
  stripeCut: number;
  platformCut: number;
  userFriendlyId?: string | null;
};

export type PurchaseReceiptEmailType = {
  transactions: PurchaseTransaction[];
  email: string;
  client: string;
  host: string;
  artist: {
    user: SafeUser;
    properties?: { emails?: { purchase?: string } } | null;
  };
};

export type ArtistPurchaseNotificationEmailType = {
  transactions: PurchaseTransaction[];
  message: string | null;
  email: string | null;
  totalGross: number;
  totalNet: number;
  currency: string;
  client: string;
};

/** The full shape of a transaction that the receipt templates expect. */
export const transactionsForEmails = async (transactionIds: string[]) => {
  return prisma.userTransaction.findMany({
    where: {
      id: {
        in: transactionIds,
      },
    },
    include: {
      user: {
        select: {
          name: true,
          email: true,
        },
      },
      tips: {
        include: {
          profile: {
            include: {
              user: {
                select: {
                  name: true,
                  email: true,
                },
              },
            },
          },
        },
      },
      trackGroupPurchases: {
        include: {
          trackGroup: {
            select: {
              id: true,
              title: true,
              urlSlug: true,
              trackGroupArtists: trackGroupArtistsInclude,
              profile: {
                include: {
                  user: {
                    select: {
                      name: true,
                      email: true,
                      urlSlug: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
      merchPurchases: {
        include: {
          options: {
            select: {
              name: true,
            },
          },
          merch: {
            include: {
              profile: {
                include: {
                  user: true,
                },
              },
            },
          },
        },
      },
      trackPurchases: {
        include: {
          track: {
            include: {
              trackGroup: {
                include: {
                  trackGroupArtists: trackGroupArtistsInclude,
                  profile: {
                    include: {
                      user: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
};

export type TransactionForEmails = Awaited<
  ReturnType<typeof transactionsForEmails>
>[number];

/**
 * The buyer's half of the sale emails. Kept separate from the artist
 * notification so a receipt can be re-sent on its own, without the artist
 * getting a second "you made a sale" email (#2286).
 */
export const sendPurchaseReceipt = async (
  artist: Profile & {
    user: SafeUser;
    properties?: { emails?: { purchase?: string } } | null;
  },
  purchaser: SafeUser,
  transactions: TransactionForEmails[]
) => {
  const { applicationUrl } = await getClient();

  await sendMailQueue.add("send-mail", {
    template: "purchase-receipt",
    message: {
      to: purchaser.email,
    },
    locals: {
      artist: withPrivateProperties(
        serializeProfile(artist),
        artist
      ) as unknown as PurchaseReceiptEmailType["artist"],
      transactions: transactions.map(
        (t) =>
          serializeUserTransaction(t, {
            emailShape: true,
          }) as unknown as PurchaseTransaction
      ),
      email: purchaser.email,
      client: applicationUrl,
      host: process.env.API_DOMAIN,
    } as PurchaseReceiptEmailType,
  });
};

/**
 * The "you made a sale" email. Goes to the payee (see resolvePayee), cc'ing
 * their accounting address, so a label set as `paymentToUser` hears about
 * every sale it gets paid for.
 */
export const sendArtistSaleNotification = async ({
  payee,
  purchaser,
  transactions,
  message,
}: {
  payee: Pick<SafeUser, "email" | "accountingEmail">;
  purchaser: SafeUser | null;
  transactions: TransactionForEmails[];
  message?: string;
}) => {
  const { applicationUrl } = await getClient();
  const serializedTransactions = transactions.map(
    (t) =>
      serializeUserTransaction(t, {
        emailShape: true,
      }) as unknown as PurchaseTransaction
  );

  await sendMailQueue.add("send-mail", {
    template: "artist-purchase-notification",
    message: {
      to: payee.email,
      cc: payee.accountingEmail,
    },
    locals: {
      transactions: serializedTransactions,
      totalGross: serializedTransactions.reduce((acc, t) => acc + t.amount, 0),
      totalNet: serializedTransactions.reduce(
        (acc, t) =>
          acc + (t.amount - (t.platformCut ?? 0) - (t.stripeCut ?? 0)),
        0
      ),
      currency:
        serializedTransactions[0]?.currency ?? (await getDefaultCurrency()),
      message: message ?? null,
      email: purchaser?.email ?? null,
      client: applicationUrl,
      host: process.env.API_DOMAIN,
    } as ArtistPurchaseNotificationEmailType,
  });
};

type SaleArtist = Profile & {
  user: SafeUser;
  paymentToUser: SafeUser | null;
  properties?: { emails?: { purchase?: string } } | null;
};

type SaleContext = {
  artist: SaleArtist;
  releasePaymentToUser?: SafeUser | null;
};

type AttachContext = {
  userId: number | null;
  user: SafeUser | null;
  transaction: Awaited<ReturnType<typeof recordCompletedTransaction>>;
  payment?: CompletedPayment;
  message?: string;
  newUser: boolean;
};

type AttachResult = {
  sale?: SaleContext;
  genericReceipt?: boolean;
  genericNotification?: boolean;
};

const requireBuyer = (userId: number | null, type: ResolvedItem["type"]) => {
  if (userId === null) {
    throw new Error(`A ${type} purchase needs a buyer`);
  }
  return userId;
};

const attachTrackGroup = async (
  item: ResolvedItem,
  { userId, user, transaction, message, newUser }: AttachContext
): Promise<AttachResult> => {
  const trackGroupId = Number(item.id);
  const purchase = await registerPurchase({
    userId: requireBuyer(userId, item.type),
    trackGroupId,
    pricePaid: item.amount,
    message: message ?? null,
    currencyPaid: transaction.currency,
    paymentProcessorKey: transaction.stripeId,
    platformCut: transaction.platformCut,
    transactionId: transaction.id,
  });

  const trackGroup = await prisma.trackGroup.findFirst({
    where: { id: trackGroupId },
    include: {
      trackGroupArtists: trackGroupArtistsInclude,
      profile: {
        include: { subscriptionTiers: true, user: true, paymentToUser: true },
      },
      paymentToUser: true,
    },
  });
  if (!trackGroup) return {};

  if (user && purchase) {
    const { applicationUrl } = await getClient();
    const isBeforeReleaseDate = trackGroup.releaseDate
      ? new Date(trackGroup.releaseDate) > new Date()
      : false;

    await sendMailQueue.add("send-mail", {
      template: newUser ? "album-download" : "album-purchase-receipt",
      message: {
        to: user.email,
      },
      locals: {
        trackGroup: (() => {
          const serialized = processSingleTrackGroup(trackGroup);
          return {
            ...serialized,
            artist: withPrivateProperties(
              serialized.artist,
              trackGroup.profile
            ),
          };
        })() as unknown as AlbumPurchaseEmailType["trackGroup"],
        purchase: purchaseForAlbumPurchaseEmail(purchase),
        isBeforeReleaseDate,
        token: purchase.singleDownloadToken,
        email: user.email,
        client: applicationUrl,
        host: process.env.API_DOMAIN,
        hasSubscriptionTiers: await hasSubscriptionTiers(trackGroup.profileId),
      },
    });

    if (transaction.amount > 0) {
      await sendBasecampAMessage(
        `New album purchase: <i>${trackGroup.title}</i> by ${trackGroup.profile.name}, purchased by <b>${user.email}</b>`
      );
    }
  }

  return {
    sale: {
      artist: trackGroup.profile,
      releasePaymentToUser: trackGroup.paymentToUser,
    },
    genericNotification: transaction.amount > 0,
  };
};

const attachTrack = async (
  item: ResolvedItem,
  { userId, transaction, message }: AttachContext
): Promise<AttachResult> => {
  const trackId = Number(item.id);
  await registerTrackPurchase({
    userId: requireBuyer(userId, item.type),
    trackId,
    message: message ?? null,
    transactionId: transaction.id,
  });

  const track = await prisma.track.findFirst({
    where: { id: trackId },
    include: {
      trackGroup: {
        include: {
          profile: {
            include: {
              subscriptionTiers: true,
              user: true,
              paymentToUser: true,
            },
          },
          paymentToUser: true,
        },
      },
    },
  });
  if (!track) return {};

  return {
    sale: {
      artist: track.trackGroup.profile,
      releasePaymentToUser: track.trackGroup.paymentToUser,
    },
    genericReceipt: true,
    genericNotification: transaction.amount > 0,
  };
};

const attachTip = async (
  profileId: number,
  { userId, user, transaction, message }: AttachContext
): Promise<AttachResult> => {
  const tip = await prisma.userProfileTip.create({
    data: {
      userId,
      profileId,
      message: message ?? null,
      transactionId: transaction.id,
    },
    include: {
      profile: {
        include: { user: true, paymentToUser: true, subscriptionTiers: true },
      },
    },
  });

  await subscribeUserToProfile(tip.profile, user);

  return {
    sale: { artist: tip.profile },
    genericReceipt: true,
    genericNotification: true,
  };
};

const attachMerch = async (
  item: ResolvedItem,
  { userId, transaction, payment }: AttachContext
): Promise<AttachResult> => {
  const merch = await prisma.merch.findFirst({
    where: { id: item.id },
    include: {
      profile: { include: { user: true, paymentToUser: true } },
    },
  });

  if (!merch) {
    logger.warn(`completePurchase: merch ${item.id} not found`);
    return {};
  }

  const quantity = item.quantity ?? 1;

  await prisma.merchPurchase.create({
    data: {
      userId,
      merchId: merch.id,
      transactionId: transaction.id,
      fulfillmentStatus: "NO_PROGRESS",
      quantity,
      ...(item.optionIds?.length && {
        options: { connect: item.optionIds.map((id) => ({ id })) },
      }),
      ...(payment?.shippingAddress && {
        shippingAddress: payment.shippingAddress,
      }),
    },
  });

  if (merch.includePurchaseTrackGroupId && userId) {
    try {
      await prisma.userTrackGroupPurchase.create({
        data: {
          trackGroupId: merch.includePurchaseTrackGroupId,
          userId,
          proGratis: true,
        },
      });
    } catch (e: any) {
      if (
        e instanceof PrismaClientKnownRequestError ||
        e?.name === "PrismaClientKnownRequestError"
      ) {
        if (e.code !== "P2002") {
          throw e;
        }
      } else {
        throw e;
      }
    }
  }

  await decrementMerchStock(merch.id, item.optionIds ?? [], quantity);

  if (userId) {
    await removeOwnedFromWishlist(userId, {
      merchId: merch.id,
      trackGroupIds: merch.includePurchaseTrackGroupId
        ? [merch.includePurchaseTrackGroupId]
        : [],
    });
  }

  logger.info(
    `completePurchase: created purchase for merch ${merch.id}, userId ${userId}`
  );

  return {
    sale: { artist: merch.profile },
    genericReceipt: true,
    genericNotification: true,
  };
};

const attachCatalogue = async (
  profileId: number,
  item: ResolvedItem,
  { userId, user, transaction, message }: AttachContext
): Promise<AttachResult> => {
  const buyerId = requireBuyer(userId, item.type);
  const profile = await prisma.profile.findFirst({
    where: { id: profileId },
    include: { user: true, paymentToUser: true },
  });
  if (!profile) return {};

  const profileTrackGroups = await findCataloguePurchasableTrackGroups(profile);
  const amountPaidPerTrackGroup = item.amount / profileTrackGroups.length;
  const appFeePerTrackGroup =
    (transaction.platformCut ?? 0) / profileTrackGroups.length;

  const purchases = await Promise.all(
    profileTrackGroups.map((trackGroup) =>
      registerPurchase({
        userId: buyerId,
        trackGroupId: Number(trackGroup.id),
        message: message ?? null,
        pricePaid: Number(amountPaidPerTrackGroup.toFixed(2)),
        currencyPaid: transaction.currency,
        paymentProcessorKey: transaction.stripeId,
        platformCut: Number(appFeePerTrackGroup.toFixed(2)),
        transactionId: transaction.id,
      })
    )
  );

  const downloadTokensByTrackGroupId = new Map(
    purchases
      .filter(
        (purchase): purchase is NonNullable<typeof purchase> =>
          purchase !== null
      )
      .map((purchase) => [purchase.trackGroupId, purchase.singleDownloadToken])
  );

  if (user && profileTrackGroups.length > 0) {
    const { applicationUrl } = await getClient();
    const serializedProfile = withPrivateProperties(
      serializeProfile(profile),
      profile
    );
    await sendMailQueue.add("send-mail", {
      template: "catalogue-receipt",
      message: {
        to: user.email,
      },
      locals: {
        artist: serializedProfile,
        trackGroups: profileTrackGroups.map((tg) => ({
          ...processSingleTrackGroup(tg),
          token: downloadTokensByTrackGroupId.get(tg.id),
        })),
        email: user.email,
        client: applicationUrl,
        host: process.env.API_DOMAIN,
        hasSubscriptionTiers: await hasSubscriptionTiers(profile.id),
      },
    });

    const catalogueAppFee = await calculateAppFee(
      item.amount,
      transaction.currency
    );
    const payee = resolvePayee({ profile });
    await sendMailQueue.add("send-mail", {
      template: "catalogue-purchase-artist-notification",
      message: {
        to: payee.email,
        cc: payee.accountingEmail,
      },
      locals: {
        artist: serializedProfile,
        pricePaid: item.amount,
        currencyPaid: transaction.currency,
        platformCut: catalogueAppFee ?? 0,
        email: user.email,
      },
    });
  }

  return { sale: { artist: profile } };
};

export const completePurchase = async (
  userId: number | null,
  items: ResolvedItem[],
  payment?: CompletedPayment,
  { newUser = false, profileId }: { newUser?: boolean; profileId?: number } = {}
) => {
  if (items.length === 0) {
    logger.error(
      `completePurchase: payment ${payment?.id} for userId ${userId} carried no items, nothing recorded`
    );
    return;
  }

  if (payment?.id) {
    const existing = await prisma.userTransaction.findFirst({
      where: { stripeId: payment.id, paymentStatus: "COMPLETED" },
    });
    if (existing) {
      logger.info(
        `completePurchase: payment ${payment.id} already recorded as transaction ${existing.id}, skipping`
      );
      return existing;
    }
  }

  const transaction = await recordCompletedTransaction(userId, payment);
  const user = userId
    ? await prisma.user.findFirst({ where: { id: userId } })
    : null;
  const resolvedProfileId = profileId ?? Number(payment?.metadata.artistId);

  let sale: SaleContext | undefined;
  let genericReceipt = false;
  let genericNotification = false;

  for (const item of items) {
    const context: AttachContext = {
      userId,
      user,
      transaction,
      payment,
      message: item.message ?? payment?.metadata.message,
      newUser,
    };
    try {
      let result: AttachResult = {};
      if (item.type === "trackGroup") {
        result = await attachTrackGroup(item, context);
      } else if (item.type === "track") {
        result = await attachTrack(item, context);
      } else if (item.type === "tip") {
        result = await attachTip(resolvedProfileId, context);
      } else if (item.type === "merch") {
        result = await attachMerch(item, context);
      } else if (item.type === "catalogue") {
        result = await attachCatalogue(resolvedProfileId, item, context);
      }
      sale ??= result.sale;
      genericReceipt ||= !!result.genericReceipt;
      genericNotification ||= !!result.genericNotification;
    } catch (e) {
      logger.error(
        `completePurchase: failed to record ${item.type} ${item.id ?? ""} for userId ${userId}, payment ${payment?.id}:`,
        e
      );
    }
  }

  if (sale && transaction.amount > 0) {
    try {
      await numberSale(transaction.id, resolvePayee(sale).id);
    } catch (e) {
      logger.error(`completePurchase: could not number ${transaction.id}`, e);
    }
  }

  if (sale && (genericReceipt || genericNotification)) {
    try {
      const transactions = await transactionsForEmails([transaction.id]);
      if (genericReceipt && user) {
        await sendPurchaseReceipt(sale.artist, user, transactions);
      }
      if (genericNotification) {
        await sendArtistSaleNotification({
          payee: resolvePayee(sale),
          purchaser: user,
          transactions,
          message:
            items.find((i) => i.message)?.message ?? payment?.metadata.message,
        });
      }
    } catch (e) {
      logger.error(`Error creating sale emails: ${e}`);
    }
  }

  return transaction;
};

const singleItem = (
  type: ResolvedItem["type"],
  id: number | undefined,
  payment?: CompletedPayment
): ResolvedItem[] => [
  {
    type,
    ...(id !== undefined && { id: String(id) }),
    quantity: 1,
    amount: payment?.amount ?? 0,
  },
];

export const handleTrackGroupPurchase = (
  userId: number,
  trackGroupId: number,
  payment?: CompletedPayment,
  newUser?: boolean
) =>
  completePurchase(
    userId,
    singleItem("trackGroup", trackGroupId, payment),
    payment,
    {
      newUser,
    }
  );

export const handleTrackPurchase = (
  userId: number,
  trackId: number,
  payment?: CompletedPayment
) => completePurchase(userId, singleItem("track", trackId, payment), payment);

export const handleProfileGift = (
  userId: number,
  profileId: number,
  payment?: CompletedPayment
) =>
  completePurchase(userId, singleItem("tip", undefined, payment), payment, {
    profileId,
  });

export const handleCataloguePurchase = (
  userId: number,
  profileId: number,
  payment?: CompletedPayment
) =>
  completePurchase(
    userId,
    singleItem("catalogue", undefined, payment),
    payment,
    { profileId }
  );

export type ArtistSubscriptionReceiptEmailType = {
  interval: "monthly" | "yearly";
  artist: Profile;
  artistUserSubscription: {
    id: number;
    amount: number;
    currency: string;
    artistSubscriptionTierId: number;
    artistSubscriptionTier: {
      name: string;
    };
  };
  user: {
    name: string;
    email: string;
  };
  email: string;
  client: string;
  host: string;
};

export type ArtistNewSubscriberAnnounceEmailType = {
  interval: "monthly" | "yearly";
  artist: Profile;
  artistUserSubscription: {
    artistSubscriptionTierId: number;
    id: number;
    amount: number;
    artistSubscriptionTier: {
      name: string;
    };
  };
  user: {
    name: string;
    email: string;
  };
  email: string;
  client: string;
  host: string;
};

export const handleFundraiserPledge = async (
  pledge: FundraiserPledge,
  currency: string
) => {
  const transaction = await prisma.userTransaction.create({
    data: {
      userId: pledge.userId,
      amount: pledge.amount,
      currency,
      createdAt: new Date(),
      paymentStatus: "PENDING",
      associatedPledge: { connect: { id: pledge.id } },
    },
  });

  logger.info(
    `Created transaction ${transaction.id} for charging pledge ${pledge.id}`
  );
  return transaction;
};

export const handleFundraiserPledgePaymentSuccess = async (
  transactionId: string
) => {
  const { applicationUrl } = await getClient();
  const transaction = await prisma.userTransaction.findFirst({
    where: {
      id: transactionId,
    },
    include: {
      associatedPledge: {
        include: {
          user: { select: { email: true } },
          fundraiser: {
            include: {
              profile: {
                select: {
                  id: true,
                  name: true,
                  urlSlug: true,
                  user: { select: { id: true } },
                  paymentToUser: { select: { id: true } },
                },
              },
              trackGroups: {
                where: { deletedAt: null },
                include: { trackGroupArtists: trackGroupArtistsInclude },
              },
            },
          },
        },
      },
    },
  });

  if (!transaction) {
    console.error(`Transaction ${transactionId} not found`);
    return;
  }

  const pledge = transaction.associatedPledge;

  if (pledge === null) {
    console.error(`Transaction ${transactionId} has no associated pledge`);
    return;
  }

  if (transaction.paymentStatus === "COMPLETED") {
    logger.info(
      `handleFundraiserPledgePaymentSuccess: transaction ${transactionId} already completed, skipping`
    );
    return;
  }

  await prisma.userTransaction.update({
    where: {
      id: transaction.id,
    },
    data: {
      paymentStatus: "COMPLETED",
    },
  });

  if (transaction.amount > 0) {
    try {
      await numberSale(
        transaction.id,
        resolvePayee({ profile: pledge.fundraiser.profile }).id
      );
    } catch (e) {
      logger.error(
        `handleFundraiserPledgePaymentSuccess: could not number ${transaction.id}`,
        e
      );
    }
  }

  await prisma.fundraiserPledge.update({
    where: {
      id: pledge.id,
    },
    data: {
      paidAt: new Date(),
      associatedTransactionId: transaction.id,
    },
  });

  const { fundraiser } = pledge;

  await prisma.notification.create({
    data: {
      userId: pledge.userId,
      notificationType: "FUNDRAISER_PLEDGE_CHARGED",
      content: `Your pledge of ${(transaction.amount / 100).toFixed(
        2
      )} ${transaction.currency.toUpperCase()} to the fundraiser "${
        fundraiser.name
      }" has been successfully processed.`,
      createdAt: new Date(),
      trackGroupId: fundraiser.trackGroups[0]?.id,
    },
  });

  await Promise.all(
    fundraiser.trackGroups.map((tg) =>
      prisma.userTrackGroupPurchase.create({
        data: {
          userId: pledge.userId,
          trackGroupId: tg.id,
          createdAt: new Date(),
          userTransactionId: transaction.id,
        },
      })
    )
  );

  await removeOwnedFromWishlist(pledge.userId, {
    trackGroupIds: fundraiser.trackGroups.map((tg) => tg.id),
  });

  await sendMailQueue.add("send-mail", {
    template: "fundraiser-success",
    message: {
      to: pledge.user.email,
    },
    locals: {
      artist: pick(fundraiser.profile, ["id", "name", "urlSlug"]),
      fundraiserName: fundraiser.name,
      email: encodeURIComponent(pledge.user.email),
      host: process.env.API_DOMAIN,
      trackGroup: fundraiser.trackGroups[0],
      currency: transaction.currency,
      pledgedAmount: pledge.amount,
      fundraisingGoal: fundraiser.goalAmount,
      client: applicationUrl,
      fundraiserUrl: fundraiserPageUrl(
        applicationUrl,
        fundraiser.profile,
        fundraiser
      ),
    },
  });
};

export const handleFundraiserPledgePaymentFailure = async (
  transactionId: string,
  urlParams: string
) => {
  const { applicationUrl } = await getClient();
  const transaction = await prisma.userTransaction.findFirst({
    where: {
      id: transactionId,
    },
    include: {
      associatedPledge: {
        include: {
          user: true,
          fundraiser: { include: { profile: true } },
        },
      },
    },
  });

  if (!transaction) {
    console.error(
      `handleFundraiserPledgePaymentFailure: Transaction ${transactionId} not found`
    );
    return;
  }

  if (!transaction.associatedPledge) {
    console.error(
      `handleFundraiserPledgePaymentFailure: Transaction ${transactionId} has no associated pledge`
    );
    return;
  }

  await prisma.userTransaction.update({
    where: {
      id: transaction.id,
    },
    data: {
      paymentStatus: "FAILED",
    },
  });

  const { fundraiser } = transaction.associatedPledge;

  await sendMailQueue.add("send-mail", {
    template: "charge-failure",
    message: {
      to: transaction.associatedPledge.user.email,
    },
    locals: {
      email: encodeURIComponent(transaction.associatedPledge?.user.email),
      host: process.env.API_DOMAIN,
      artistName: fundraiser.profile.name,
      fundraiserName: fundraiser.name,
      currency: transaction.currency,
      amount: transaction.associatedPledge.amount,
      client: applicationUrl,
      urlParams,
    },
  });
};
