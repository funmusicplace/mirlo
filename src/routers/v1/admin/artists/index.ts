import prisma from "@mirlo/prisma";
import { Prisma, PaymentProcessorName } from "@mirlo/prisma/client";
import { NextFunction, Request, Response } from "express";

import {
  userAuthenticated,
  userHasPermission,
} from "../../../../auth/passport";
import { serializeProfile } from "../../../../serializers/artist";
import {
  hasPaymentAccount,
  paymentAccountsSelect,
  withStripeAccountId,
} from "../../../../utils/payments/paymentAccount";

export default function () {
  const operations = {
    GET: [userAuthenticated, userHasPermission("admin"), GET],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    const {
      skip: skipQuery,
      take,
      name,
      acceptPayments,
      email,
      type,
    } = req.query;
    try {
      let where: Prisma.ProfileWhereInput = {
        deletedAt: null,
        type: { not: "LISTENER" },
      };

      if (type === "ARTIST" || type === "LABEL") {
        where.type = type;
      }
      if (name && typeof name === "string") {
        where.name = { contains: name, mode: "insensitive" };
      }
      if (acceptPayments) {
        where.user = { ...hasPaymentAccount(PaymentProcessorName.STRIPE) };
      }
      if (email && typeof email === "string") {
        if (!where.user) {
          where.user = {};
        }
        where.user.email = { contains: email, mode: "insensitive" };
      }
      const itemCount = await prisma.profile.count({ where });
      const artists = await prisma.profile.findMany({
        where,
        skip: skipQuery ? Number(skipQuery) : undefined,
        take: take ? Number(take) : undefined,
        include: {
          avatar: true,
          background: true,
          user: {
            select: {
              email: true,
              ...paymentAccountsSelect,
            },
          },
        },
        orderBy: {
          createdAt: "desc",
        },
      });
      res.json({
        results: artists.map((artist) =>
          serializeProfile({
            ...artist,
            user: withStripeAccountId(artist.user),
          })
        ),
        total: itemCount,
      });
    } catch (e) {
      next(e);
    }
  }

  GET.apiDoc = {
    summary: "Returns all artists",
    parameters: [
      {
        in: "query",
        name: "type",
        type: "string",
        enum: ["ARTIST", "LABEL"],
        required: false,
      },
    ],
    responses: {
      200: {
        description: "A list of artists",
        schema: {
          type: "array",
          items: {
            $ref: "#/definitions/Artist",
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

  return operations;
}
