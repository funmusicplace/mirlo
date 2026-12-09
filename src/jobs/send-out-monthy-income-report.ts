import prisma from "@mirlo/prisma";
import { compact, countBy, groupBy, keyBy, partition, uniq } from "lodash";

import logger from "../logger";
import { BULK_MAIL_PRIORITY, sendMailQueue } from "../queues/send-mail-queue";
import { serializeProfileUserSubscription } from "../serializers/profileUserSubscription";
import { serializeUserTransaction } from "../serializers/userTransaction";
import { getClient } from "../utils/getClient";
import { findSales } from "../utils/sales";

type ReportSale = {
  artist: { name: string; id: number }[];
  datePurchased: string;
  saleType: string;
  title: string;
  user: { name: string; email: string };
  currency: string;
  amount: number;
  artistUserSubscriptionCharges?: {
    artistUserSubscription?: {
      artistSubscriptionTier: {
        name: string;
        interval: string;
      };
    };
  }[];
};

export type MonthlyIncomeReportEmailType = {
  user: { name: string; email: string };
  /** One-off sales: albums, tracks, merch and tips. */
  sales: (ReportSale & { saleKind: "merch" | "album" | "track" | "tip" })[];
  subscriptionPayments: ReportSale[];
  cancelledSubscriptions: {
    amount: number;
    deleteReason: string | null;
    user: { name: string | null };
    artistSubscriptionTier: {
      name: string;
      artist: { user: { currency: string | null } };
    };
  }[];
  newFollowerCount: number;
  unfollowCount: number;
  salesTotal: number;
  subscriptionTotal: number;
  totalIncome: number;
  /** Artists sell in a single currency, so one code labels every amount. */
  currency: string;
  host: string;
  client: string;
};

type Sale = Awaited<ReturnType<typeof findSales>>[number];

const isSubscriptionPayment = (sale: Sale) =>
  sale.profileUserSubscriptionCharges.length > 0;

const saleKind = (sale: Sale) => {
  if (sale.merchPurchases.length) return "merch";
  if (sale.trackGroupPurchases.length) return "album";
  if (sale.trackPurchases.length) return "track";
  return "tip";
};

const sumAmounts = (sales: { amount: number }[]) =>
  sales.reduce((sum, sale) => sum + sale.amount, 0);

const reportCurrency = (
  sales: { currency: string }[],
  cancellations: {
    profileSubscriptionTier: { profile: { user: { currency: string | null } } };
  }[]
) =>
  sales[0]?.currency ||
  cancellations[0]?.profileSubscriptionTier.profile.user.currency ||
  "usd";

const sendOutMonthlyIncomeReport = async () => {
  try {
    const startOfLastMonth = new Date();
    startOfLastMonth.setDate(1);
    startOfLastMonth.setHours(0, 0, 0, 0);
    startOfLastMonth.setMonth(startOfLastMonth.getMonth() - 1);
    const endOfLastMonth = new Date(startOfLastMonth);
    endOfLastMonth.setMonth(endOfLastMonth.getMonth() + 1);
    const allArtists = await prisma.profile.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        user: { select: { name: true, email: true } },
        userId: true,
      },
    });

    const sales = await findSales({
      artistId: allArtists.map((artist) => artist.id),
      sinceDate: startOfLastMonth.toISOString(),
      untilDate: endOfLastMonth.toISOString(),
      orderBy: { datePurchased: "asc" },
    });

    const [buyerRows, endedSubscriptions, newFollows] = await Promise.all([
      // findSales doesn't return the buyer (the public supporters endpoint
      // uses it too, so it must not carry buyer PII) — look buyers up
      // separately.
      prisma.user.findMany({
        where: { id: { in: uniq(compact(sales.map((sale) => sale.userId))) } },
        select: { id: true, name: true, email: true },
      }),
      // Subscriptions that ended last month. TIER_SWITCHED is excluded: the
      // supporter is still subscribed on another tier, so it isn't lost
      // income. An artist whose only news is a cancellation still gets a
      // report, so this isn't scoped to `sales`.
      prisma.profileUserSubscription.findMany({
        where: {
          deletedAt: { gte: startOfLastMonth, lt: endOfLastMonth },
          OR: [
            { deleteReason: null },
            { deleteReason: { not: "TIER_SWITCHED" } },
          ],
          profileSubscriptionTier: {
            profile: { deletedAt: null },
          },
        },
        select: {
          amount: true,
          deleteReason: true,
          user: { select: { name: true } },
          profileSubscriptionTier: {
            select: {
              name: true,
              profile: {
                select: { userId: true, user: { select: { currency: true } } },
              },
            },
          },
        },
      }),
      prisma.profileUserSubscription.findMany({
        where: {
          amount: 0,
          createdAt: { gte: startOfLastMonth, lt: endOfLastMonth },
          profileSubscriptionTier: {
            profile: { deletedAt: null },
          },
        },
        select: {
          profileSubscriptionTier: {
            select: { profile: { select: { userId: true } } },
          },
        },
      }),
    ]);
    const buyers = keyBy(buyerRows, "id");
    const byArtistUser = (subscription: {
      profileSubscriptionTier: { profile: { userId: number } };
    }) => subscription.profileSubscriptionTier.profile.userId;
    const [cancelledSubscriptions, unfollows] = partition(
      endedSubscriptions,
      (subscription) => subscription.amount > 0
    );
    const groupedCancellations = groupBy(cancelledSubscriptions, byArtistUser);
    const unfollowCounts = countBy(unfollows, byArtistUser);
    const newFollowerCounts = countBy(newFollows, byArtistUser);

    const artistUsers = keyBy(allArtists, "userId");
    const clientUrl = (await getClient()).applicationUrl;

    const groupedSales = groupBy(sales, (a) => a.artist[0].userId);
    const recipientIds = uniq([
      ...Object.keys(groupedSales),
      ...Object.keys(groupedCancellations),
      ...Object.keys(unfollowCounts),
      ...Object.keys(newFollowerCounts),
    ]);
    for (const userId of recipientIds) {
      const userSales = groupedSales[userId] ?? [];
      const cancellations = groupedCancellations[userId] ?? [];
      const artistUser = artistUsers[userId]?.user;
      if (!artistUser) {
        continue;
      }

      const serializeSale = (sale: Sale) =>
        serializeUserTransaction({
          ...sale,
          user: {
            name: (sale.userId && buyers[sale.userId]?.name) || "",
            email: (sale.userId && buyers[sale.userId]?.email) || "",
          },
        });
      const oneOffSales = userSales.filter(
        (sale) => !isSubscriptionPayment(sale)
      );
      const subscriptionPayments = userSales.filter(isSubscriptionPayment);
      const salesTotal = sumAmounts(oneOffSales);
      const subscriptionTotal = sumAmounts(subscriptionPayments);

      // Ensure user.name is not null
      const user = { ...artistUser, name: artistUser.name || "" };
      try {
        await sendMailQueue.add(
          "send-mail",
          {
            template: "announce-monthly-income-report",
            message: {
              to: user.email,
            },
            locals: {
              user,
              sales: oneOffSales.map((sale) => ({
                ...serializeSale(sale),
                saleKind: saleKind(sale),
              })),
              subscriptionPayments: subscriptionPayments.map(serializeSale),
              cancelledSubscriptions: cancellations.map((subscription) =>
                serializeProfileUserSubscription(subscription)
              ),
              newFollowerCount: newFollowerCounts[userId] ?? 0,
              unfollowCount: unfollowCounts[userId] ?? 0,
              salesTotal,
              subscriptionTotal,
              totalIncome: salesTotal + subscriptionTotal,
              currency: reportCurrency(userSales, cancellations),
              host: process.env.API_DOMAIN || "",
              client: clientUrl,
            } satisfies MonthlyIncomeReportEmailType,
          },
          { priority: BULK_MAIL_PRIORITY }
        );
      } catch (error) {
        logger.error(
          `Error sending out monthly income report to artist ${userId} (${user.email})`,
          error
        );
      }
    }
    // const groupedSubscriptions = groupBy(allSubscriptions, "userId");
  } catch (error) {
    logger.error("Error sending out monthly receipts", error);
    throw error;
  }
};

export default sendOutMonthlyIncomeReport;
