import prisma from "@mirlo/prisma";
import { Prisma } from "@mirlo/prisma/client";
import { NextFunction, Request, Response } from "express";
import { set } from "lodash";

import { userAuthenticated, userHasPermission } from "../../../auth/passport";
import { getDateRange } from "../../../utils/dateRange";
import { serializeProfileUserSubscription } from "../../../serializers/profileUserSubscription";

export default function () {
  const operations = {
    GET: [userAuthenticated, userHasPermission("admin"), GET],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    const {
      skip: skipQuery,
      take,
      lastSubscription,
      email,
      artistName,
    } = req.query as {
      skip: string;
      take: string;
      lastSubscription: string;
      email?: string;
      artistName?: string;
    };

    try {
      let where: Prisma.ProfileUserSubscriptionWhereInput = {};

      const dateRange = getDateRange(lastSubscription);
      if (dateRange) {
        set(
          where,
          "profileUserSubscriptionCharges.some.createdAt.gte",
          dateRange.gte
        );
        if (dateRange.lt) {
          set(
            where,
            "profileUserSubscriptionCharges.some.createdAt.lt",
            dateRange.lt
          );
        }
      }

      if (email && typeof email === "string") {
        where.user = { email: { contains: email, mode: "insensitive" } };
      }
      if (artistName && typeof artistName === "string") {
        where.profileSubscriptionTier = {
          profile: { name: { contains: artistName, mode: "insensitive" } },
        };
      }

      const itemCount = await prisma.profileUserSubscription.count({ where });

      const subscriptions = await prisma.profileUserSubscription.findMany({
        where,
        skip: skipQuery ? Number(skipQuery) : undefined,
        take: take ? Number(take) : undefined,
        include: {
          user: true,
          profileSubscriptionTier: {
            include: {
              profile: {
                include: { user: { select: { currency: true } } },
              },
            },
          },
          profileUserSubscriptionCharges: {
            include: {
              transaction: true,
            },
          },
        },
        orderBy: {
          createdAt: "desc",
        },
      });
      res.json({
        results: subscriptions.map((sub) =>
          serializeProfileUserSubscription(sub)
        ),
        total: itemCount,
      });
    } catch (e) {
      next(e);
    }
  }

  GET.apiDoc = {
    summary: "Returns all subscriptions",
    parameters: [
      { in: "query", name: "email", type: "string", required: false },
      { in: "query", name: "artistName", type: "string", required: false },
    ],
    responses: {
      200: {
        description: "A list of subscriptions",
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
