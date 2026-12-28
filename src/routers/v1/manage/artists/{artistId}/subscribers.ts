import prisma from "@mirlo/prisma";
import { PrismaClientKnownRequestError } from "@prisma/client/runtime/client";
import { NextFunction, Request, Response } from "express";
import { uniqBy } from "lodash";

import {
  profileBelongsToLoggedInUser,
  userAuthenticated,
  userOrAppAuthenticated,
  requireProfileCapability,
} from "../../../../../auth/passport";
import logger from "../../../../../logger";
import { serializeProfileUserSubscription } from "../../../../../serializers/profileUserSubscription";
import { findProfileIdForURLSlug } from "../../../../../utils/artist";
import { downloadCSVFile } from "../../../../../utils/download";
import { AppError } from "../../../../../utils/error";
import {
  grantSubscriptionTierMerch,
  grantSubscriptionTierReleases,
} from "../../../../../utils/subscriptionTier";
import { canProfileImportSubscribers } from "../../../../../utils/trustLevel";

type SubscriberRow = {
  deleteReason?: string | null;
  deletedAt?: Date | null;
  nextBillingDate?: Date | null;
  expiresAt?: Date | null;
};

const csvColumns = [
  {
    label: "Email",
    value: "user.email",
  },
  {
    label: "Amount",
    value: (row: { amount: number }) => (row.amount / 100).toFixed(2),
  },
  {
    label: "Currency",
    value: "currency",
  },
  {
    label: "Subscription Tier ID",
    value: "artistSubscriptionTierId",
  },
  {
    label: "Subscription Tier Name",
    value: "artistSubscriptionTier.name",
  },
  {
    label: "Status",
    value: (row: SubscriberRow) =>
      row.deletedAt ? "ended" : row.deleteReason ? "cancelling" : "active",
  },
  {
    label: "Next Renew Date",
    value: (row: SubscriberRow) =>
      row.deletedAt || row.deleteReason ? "" : (row.nextBillingDate ?? ""),
  },
  {
    label: "Cancel At",
    value: (row: SubscriberRow) =>
      !row.deletedAt && row.deleteReason ? (row.nextBillingDate ?? "") : "",
  },
  {
    label: "Expires At",
    value: (row: SubscriberRow) => row.expiresAt ?? "",
  },
  {
    label: "Ended At",
    value: (row: SubscriberRow) => row.deletedAt ?? "",
  },
  {
    label: "End Reason",
    value: (row: SubscriberRow) =>
      row.deletedAt ? (row.deleteReason ?? "") : "",
  },
  {
    label: "Created At",
    value: "createdAt",
  },
  {
    label: "Updated At",
    value: "updatedAt",
  },
  {
    label: "Shipping Name",
    value: "shippingAddress.name",
  },
  {
    label: "Shipping Address Line 1",
    value: "shippingAddress.address.line1",
  },
  {
    label: "Shipping Address Line 2",
    value: "shippingAddress.address.line2",
  },
  {
    label: "Shipping City",
    value: "shippingAddress.address.city",
  },
  {
    label: "Shipping State",
    value: "shippingAddress.address.state",
  },
  {
    label: "Shipping Postal Code",
    value: "shippingAddress.address.postal_code",
  },
  {
    label: "Shipping Country",
    value: "shippingAddress.address.country",
  },
];

export default function () {
  const operations = {
    GET: [userAuthenticated, profileBelongsToLoggedInUser, GET],
    POST: [
      userOrAppAuthenticated,
      profileBelongsToLoggedInUser,
      requireProfileCapability("subscriberImport"),
      POST,
    ],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    let { artistId }: { artistId?: string } = req.params;

    try {
      const parsedId = await findProfileIdForURLSlug(artistId);

      if (!parsedId) {
        throw new AppError({
          httpCode: 400,
          description: "Invalid artist id",
        });
      }

      const includeEnded = req.query?.includeEnded === "true";

      const subscribers = await prisma.profileUserSubscription.findMany({
        where: {
          profileSubscriptionTier: {
            profileId: parsedId,
            ...(includeEnded ? {} : { deletedAt: null }),
          },
          deletedAt: includeEnded ? {} : null,
        },
        select: {
          id: true,
          amount: true,
          deleteReason: true,
          deletedAt: true,
          createdAt: true,
          updatedAt: true,
          profileSubscriptionTierId: true,
          user: {
            select: {
              id: true,
              email: true,
            },
          },
          shippingAddress: true,
          nextBillingDate: true,
          expiresAt: true,
          profileSubscriptionTier: true,
          profileUserSubscriptionCharges: {
            select: {
              id: true,
              transactionId: true,
              transaction: {
                select: {
                  platformCut: true,
                  stripeCut: true,
                  paymentStatus: true,
                },
              },
            },
            orderBy: { createdAt: "desc" },
          },
        },
        orderBy: {
          nextBillingDate: "desc",
        },
      });

      if (req.query?.format === "csv") {
        return downloadCSVFile(
          res,
          "subscribers.csv",
          csvColumns,
          subscribers.map((sub) => serializeProfileUserSubscription(sub))
        );
      }

      res.json({
        results: subscribers.map((sub) =>
          serializeProfileUserSubscription(sub)
        ),
      });
    } catch (e) {
      next(e);
    }
  }

  GET.apiDoc = {
    summary: "Returns an artists subscribers",
    parameters: [
      {
        in: "query",
        name: "includeEnded",
        type: "string",
        enum: ["true", "false"],
        description: "Also return subscriptions that have ended",
      },
      {
        in: "query",
        name: "format",
        type: "string",
        enum: ["csv"],
      },
    ],
    responses: {
      200: {
        description: "A list of artist's subscribers",
        schema: {
          type: "array",
          items: {
            type: "object",
            properties: {
              userId: {
                description: "ID",
                type: "number",
              },
            },
          },
        },
      },
      default: {
        description: "An error occurred",
        schema: {
          additionalProperties: true,
        },
      },
    },
  };

  async function POST(req: Request, res: Response, next: NextFunction) {
    const log = req.logger ?? logger;
    let { artistId }: { artistId?: string } = req.params;

    const { artistSubscriptionTierId, confirmedNoSpam } = req.body as {
      artistSubscriptionTierId?: number;
      confirmedNoSpam?: boolean;
    };
    const subscribers = (
      req.body as { subscribers: { email: string; name?: string }[] }
    ).subscribers.map((s) => ({
      email: s.email.trim().toLowerCase(),
      name: s.name?.trim() || undefined,
    }));
    const expiresAt = req.body.expiresAt
      ? new Date(req.body.expiresAt)
      : undefined;

    try {
      const parsedArtistId = await findProfileIdForURLSlug(artistId);

      if (!parsedArtistId) {
        throw new AppError({
          httpCode: 400,
          description: "Invalid artist id",
        });
      }

      if (!(await canProfileImportSubscribers(parsedArtistId, req.user))) {
        throw new AppError({
          httpCode: 403,
          description:
            "Importing subscribers is available once the artist's payment account is verified",
        });
      }

      if (expiresAt && !(expiresAt > new Date())) {
        throw new AppError({
          httpCode: 400,
          description: "The expiry date must be in the future",
        });
      }

      if (confirmedNoSpam !== true) {
        throw new AppError({
          httpCode: 400,
          description:
            "Confirm that these people agreed to hear from you before importing them",
        });
      }

      // When a specific tier is requested, add subscribers to it; otherwise
      // fall back to the artist's default (follow) tier.
      const tier = artistSubscriptionTierId
        ? await prisma.profileSubscriptionTier.findFirst({
            where: {
              id: Number(artistSubscriptionTierId),
              profileId: parsedArtistId,
              deletedAt: null,
            },
          })
        : await prisma.profileSubscriptionTier.findFirst({
            where: {
              isDefaultTier: true,
              profileId: parsedArtistId,
            },
          });

      if (tier) {
        await Promise.all(
          uniqBy(subscribers, "email").map(async (subscriber) => {
            const created = await prisma.user.upsert({
              where: {
                email: subscriber.email,
              },
              create: {
                email: subscriber.email,
              },
              update: {
                updatedAt: new Date(),
              },
            });

            const found = await prisma.profileUserSubscription.findUnique({
              where: {
                userId_profileSubscriptionTierId: {
                  userId: created.id,
                  profileSubscriptionTierId: tier.id,
                },
              },
            });

            if (found?.deletedAt) {
              await prisma.profileUserSubscription.update({
                where: { id: found.id },
                data: {
                  deletedAt: null,
                  deleteReason: null,
                  amount: 0,
                  platformCut: null,
                  stripeSubscriptionKey: null,
                  stripeAccountId: null,
                  nextBillingDate: null,
                  expiresAt: expiresAt ?? null,
                  shippingAddress: subscriber.name
                    ? { name: subscriber.name }
                    : undefined,
                },
              });
              await grantSubscriptionTierReleases({
                userId: created.id,
                tierId: tier.id,
              });
              await grantSubscriptionTierMerch(found.id);
            } else if (
              found &&
              !found.stripeSubscriptionKey &&
              (expiresAt || subscriber.name)
            ) {
              await prisma.profileUserSubscription.update({
                where: { id: found.id },
                data: {
                  expiresAt,
                  shippingAddress: subscriber.name
                    ? {
                        ...((found.shippingAddress as object) ?? {}),
                        name: subscriber.name,
                      }
                    : undefined,
                },
              });
            }

            if (!found) {
              try {
                const added = await prisma.profileUserSubscription.create({
                  data: {
                    userId: created.id,
                    profileSubscriptionTierId: tier.id,
                    amount: 0,
                    expiresAt,
                    shippingAddress: subscriber.name
                      ? { name: subscriber.name }
                      : undefined,
                  },
                });

                // Match the privileges of a paying subscriber: grant access to
                // any albums attached to the tier. No transaction is created,
                // which is what marks this subscription as "free".
                await grantSubscriptionTierReleases({
                  userId: created.id,
                  tierId: tier.id,
                });
                await grantSubscriptionTierMerch(added.id);
              } catch (e) {
                log.error(`subscribers error code: ${(e as any).code} ${e}`);
                if ((e as any).code === "P2002") {
                  log.error("instance of prismaclient");
                  // do nothing, unique constraint failed
                  // https://www.prisma.io/docs/orm/reference/error-reference#p2002
                  log.error(
                    "err",
                    (e as PrismaClientKnownRequestError).cause,
                    (e as PrismaClientKnownRequestError).name,
                    (e as PrismaClientKnownRequestError).code,
                    (e as PrismaClientKnownRequestError).meta
                  );
                  return;
                } else {
                  throw e;
                }
              }
            }
          })
        );
        await prisma.user.findMany({
          where: { email: { in: subscribers.map((s) => s.email) } },
        });
      }
      res.json({
        message: "Success",
      });
    } catch (e) {
      next(e);
    }
  }

  POST.apiDoc = {
    summary: "Adds subscribers to a user's account",
    parameters: [
      {
        in: "path",
        name: "artistId",
        required: true,
        type: "string",
      },
      {
        in: "body",
        name: "subscribers",
        schema: {
          description: "The list of subscribers to add",
          required: ["subscribers", "confirmedNoSpam"],
          type: "object",
          properties: {
            subscribers: {
              description: "The list of subscribers",
              type: "array",
              items: {
                type: "object",
                required: ["email"],
                properties: {
                  email: { type: "string" },
                  name: {
                    type: "string",
                    description:
                      "Stored as the subscription's shipping name, not on the user's account",
                  },
                },
              },
            },
            artistSubscriptionTierId: {
              description:
                "The tier to add subscribers to. Defaults to the artist's default (follow) tier.",
              type: "integer",
            },
            expiresAt: {
              description:
                "When these free subscriptions end and drop to the default (follow) tier. Also extends an existing free subscription to the tier.",
              type: "string",
              format: "date-time",
            },
            confirmedNoSpam: {
              description:
                "Must be true: the artist confirms these people agreed to hear from them",
              type: "boolean",
            },
          },
        },
      },
    ],
    responses: {
      200: {
        description: "Added new subscribers",
      },
      default: {
        description: "An error occurred",
        schema: {
          additionalProperties: true,
        },
      },
    },
  };

  return operations;
}
