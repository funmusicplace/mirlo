import prisma from "@mirlo/prisma";
import { Profile } from "@mirlo/prisma/client";

import { logger } from "../logger";
import { sendMailQueue } from "../queues/send-mail-queue";
import { serializeProfileUserSubscription } from "../serializers/profileUserSubscription";
import { withPrivateProperties } from "../serializers/utils";

import { getClient } from "./getClient";
import {
  PlatformCurrencyValue,
  withPlatformCurrency,
} from "./payments/completedPayment";
import { resolvePayee } from "./payments/payee";
import { numberSale } from "./saleNumber";
import {
  grantSubscriptionTierMerch,
  grantSubscriptionTierReleases,
} from "./subscriptionTier";

export type ArtistSubscriptionReceiptEmailType = {
  interval: "MONTH" | "YEAR";
  artist: Omit<Profile, "apPrivateKey">;
  host: string;
  isNewSubscription: boolean;
  client: string;
  currency: string;
  artistUserSubscription: {
    id: number;
    createdAt: Date;
    updatedAt: Date;
    amount: number;
    artistSubscriptionTierId: number;
    artistSubscriptionTier: {
      name: string;
    };
  };
};

export type ArtistNewSubscriberAnnounceEmailType = {
  interval: "MONTH" | "YEAR";
  artist: Omit<Profile, "apPrivateKey">;
  isNewSubscription: boolean;
  artistUserSubscription: {
    artistSubscriptionTierId: number;
    id: number;
    amount: number;
    artistSubscriptionTier: {
      name: string;
    };
  };
  user: {
    name: string | null;
    email: string;
  };
  transaction?: {
    amount: number;
    currency: string;
    platformCut: number | null;
    stripeCut: number | null;
  };
  email: string;
  client: string;
  host: string;
};

/**
 * We'll probably want to change this to be more neutral. Right now we assume the payment processor is Stripe.
 * @param processorPaymentReferenceId
 * @param processorSubscriptionReferenceId
 */
export const manageSubscriptionReceipt = async ({
  processorPaymentReferenceId,
  processorSubscriptionReferenceId,
  amountPaid,
  currency,
  platformCut,
  paymentProcessorFee,
  status,
  urlParams,
  nextBillingDate,
  billingReason,
  platformCurrencyValue,
  tierId,
}: {
  processorPaymentReferenceId: string;
  processorSubscriptionReferenceId: string;
  amountPaid: number;
  currency: string;
  platformCut: number;
  paymentProcessorFee: number;
  status: "FAILED" | "COMPLETED";
  urlParams?: string;
  nextBillingDate?: Date;
  billingReason: null | string;
  platformCurrencyValue?: PlatformCurrencyValue;
  tierId?: number;
}) => {
  if (status === "COMPLETED") {
    const existing = await prisma.userTransaction.findFirst({
      where: {
        stripeId: processorPaymentReferenceId,
        paymentStatus: "COMPLETED",
      },
    });
    if (existing) {
      logger.info(
        `invoice.paid: ${processorPaymentReferenceId} already recorded as transaction ${existing.id}, skipping`
      );
      return;
    }
  }

  const isNewSubscription = billingReason === "subscription_create";
  const profileUserSubscription =
    await prisma.profileUserSubscription.findFirst({
      where: {
        stripeSubscriptionKey: processorSubscriptionReferenceId,
        deletedAt: null,
        ...(tierId && { profileSubscriptionTierId: tierId }),
      },
      include: {
        user: true,
        profileSubscriptionTier: {
          include: {
            profile: {
              include: {
                user: true,
                paymentToUser: true,
              },
            },
          },
        },
      },
    });
  if (!profileUserSubscription && tierId) {
    throw new Error(
      `invoice.paid: ${processorPaymentReferenceId} is for tier ${tierId}, which ${processorSubscriptionReferenceId} hasn't been switched to yet`
    );
  }
  if (profileUserSubscription) {
    let rewardMerch: { title: string }[] = [];
    const transaction = await prisma.$transaction(async (tx) => {
      const transaction = await tx.userTransaction.create({
        data: {
          userId: profileUserSubscription.userId,
          amount: amountPaid,
          currency,
          platformCut,
          stripeId: processorPaymentReferenceId,
          stripeCut: paymentProcessorFee,
          ...withPlatformCurrency(platformCurrencyValue),
          paymentStatus: status,
        },
      });
      const created = await tx.profileUserSubscriptionCharge.create({
        data: {
          profileUserSubscriptionId: profileUserSubscription.id,
          transactionId: transaction.id,
        },
      });
      logger.info(
        `invoice.paid: ${processorPaymentReferenceId} created subscription charge: ${created.id}`
      );

      // Update next billing date if provided
      if (status === "COMPLETED" && nextBillingDate) {
        await tx.profileUserSubscription.update({
          where: { id: profileUserSubscription.id },
          data: { nextBillingDate },
        });

        const grantedCount = await grantSubscriptionTierReleases(
          {
            userId: profileUserSubscription.userId,
            tierId: profileUserSubscription.profileSubscriptionTierId,
            userTransactionId: transaction.id,
          },
          tx
        );
        if (grantedCount > 0) {
          logger.info(
            `invoice.paid: ${processorPaymentReferenceId} has ${grantedCount} pro grata track groups, granting access`
          );
        }

        if (isNewSubscription) {
          rewardMerch = await grantSubscriptionTierMerch(
            profileUserSubscription.id,
            tx
          );
        }
      }
      return transaction;
    });

    if (status === "COMPLETED" && transaction.amount > 0) {
      try {
        await numberSale(
          transaction.id,
          resolvePayee({
            profile: profileUserSubscription.profileSubscriptionTier.profile,
          }).id
        );
      } catch (e) {
        logger.error(`invoice.paid: could not number ${transaction.id}`, e);
      }
    }

    logger.info(
      `invoice.paid: ${processorPaymentReferenceId} found subscription, sending receipt`
    );

    const client = await getClient();
    const serializedSubscription = serializeProfileUserSubscription(
      profileUserSubscription
    );
    const serializedTier = serializedSubscription.artistSubscriptionTier;
    const artistUserSubscriptionForEmail = {
      id: serializedSubscription.id,
      createdAt: serializedSubscription.createdAt,
      updatedAt: serializedSubscription.updatedAt,
      amount: transaction.amount,
      artistSubscriptionTierId: serializedSubscription.artistSubscriptionTierId,
      artistSubscriptionTier: {
        name: serializedTier.name,
      },
    };
    if (status === "COMPLETED") {
      await sendMailQueue.add("send-mail", {
        template: "artist-subscription-receipt",
        message: {
          to: profileUserSubscription.user.email,
        },
        locals: {
          isNewSubscription,
          interval: serializedTier.interval,
          artist: withPrivateProperties(
            serializedTier.artist,
            profileUserSubscription.profileSubscriptionTier.profile
          ),
          artistUserSubscription: artistUserSubscriptionForEmail,
          host: process.env.API_DOMAIN,
          client: client.applicationUrl,
          currency: transaction.currency,
        } as ArtistSubscriptionReceiptEmailType,
      });

      // Notify the artist (or payment-to user if set) of the subscription payment/renewal.
      // Renewals are skipped when the notification *recipient* opted into
      // combining subscription emails into the monthly income report; new
      // subscribers are always announced.
      const payee = resolvePayee({
        artist: profileUserSubscription.profileSubscriptionTier.profile,
      });

      const shouldNotifyArtist =
        isNewSubscription ||
        billingReason === "subscription_update" ||
        !payee.combineSubscriptionEmails;

      if (shouldNotifyArtist) {
        await sendMailQueue.add("send-mail", {
          template: "artist-new-subscriber-announce",
          message: {
            to: payee.email,
            cc: payee.accountingEmail,
          },
          locals: {
            isNewSubscription,
            interval: serializedTier.interval,
            artist: serializedTier.artist,
            artistUserSubscription: {
              id: serializedSubscription.id,
              amount: serializedSubscription.amount,
              artistSubscriptionTierId:
                serializedSubscription.artistSubscriptionTierId,
              artistSubscriptionTier: {
                name: serializedTier.name,
              },
            },
            user: {
              name: profileUserSubscription.user.name,
              email: profileUserSubscription.user.email,
            },
            transaction: {
              amount: transaction.amount,
              currency: transaction.currency,
              platformCut: transaction.platformCut ?? 0,
              stripeCut: transaction.stripeCut ?? 0,
            },
            email: profileUserSubscription.user.email,
            host: process.env.API_DOMAIN,
            client: client.applicationUrl,
          } as ArtistNewSubscriberAnnounceEmailType,
        });
      }
      await sendMerchRewardEmails(profileUserSubscription.id, rewardMerch);
    } else if (urlParams && status === "FAILED") {
      await sendMailQueue.add("send-mail", {
        template: "charge-failure",
        message: {
          to: profileUserSubscription.user.email,
        },
        locals: {
          artist: serializedTier.artist,
          email: encodeURIComponent(profileUserSubscription.user.email),
          host: process.env.API_DOMAIN,
          artistName: serializedTier.artist.name,
          tierName: serializedTier.name,
          currency: transaction.currency,
          amount: profileUserSubscription.amount,
          client: client.applicationUrl,
          urlParams,
        },
      });
    }
  }
};

export const sendMerchRewardEmails = async (
  profileUserSubscriptionId: number,
  merch: { title: string }[]
) => {
  if (merch.length === 0) {
    return;
  }
  const subscription = await prisma.profileUserSubscription.findUniqueOrThrow({
    where: { id: profileUserSubscriptionId },
    include: {
      user: true,
      profileSubscriptionTier: {
        include: { profile: { include: { user: true, paymentToUser: true } } },
      },
    },
  });
  const { profile, name: tierName } = subscription.profileSubscriptionTier;
  const payee = resolvePayee({ artist: profile });
  const client = await getClient();
  const locals = {
    artistName: profile.name,
    artistUrlSlug: profile.urlSlug,
    tierName,
    merchTitles: merch.map((m) => m.title),
    supporterName: subscription.user.name,
    supporterEmail: subscription.user.email,
    client: client.applicationUrl,
  };
  await sendMailQueue.add("send-mail", {
    template: "merch-reward-order",
    message: { to: subscription.user.email },
    locals,
  });
  await sendMailQueue.add("send-mail", {
    template: "artist-merch-reward-order",
    message: { to: payee.email, cc: payee.accountingEmail },
    locals,
  });
};
