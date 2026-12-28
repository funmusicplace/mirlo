import prisma from "@mirlo/prisma";
import { Prisma } from "@mirlo/prisma/client";
import { NextFunction, Request, Response } from "express";

import { userAuthenticated, userHasPermission } from "../../../auth/passport";
import { serializeFundraiser } from "../../../serializers/fundraiser";

export default function () {
  const operations = {
    GET: [userAuthenticated, userHasPermission("admin"), GET],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    const { skip, take, name, artistName } = req.query as {
      skip?: string;
      take?: string;
      name?: string;
      artistName?: string;
    };

    try {
      const where: Prisma.FundraiserWhereInput = {};

      if (name) {
        where.name = { contains: name, mode: "insensitive" };
      }
      if (artistName) {
        where.profile = { name: { contains: artistName, mode: "insensitive" } };
      }

      const total = await prisma.fundraiser.count({ where });
      const fundraisers = await prisma.fundraiser.findMany({
        where,
        skip: skip ? Number(skip) : undefined,
        take: take ? Number(take) : undefined,
        include: {
          profile: {
            select: {
              id: true,
              name: true,
              urlSlug: true,
              user: { select: { currency: true } },
            },
          },
        },
        orderBy: { createdAt: "desc" },
      });

      res.json({
        results: fundraisers.map((fundraiser) =>
          serializeFundraiser(fundraiser)
        ),
        total,
      });
    } catch (e) {
      next(e);
    }
  }

  GET.apiDoc = {
    summary: "Returns all fundraisers",
    parameters: [
      { in: "query", name: "skip", type: "number", required: false },
      { in: "query", name: "take", type: "number", required: false },
      { in: "query", name: "name", type: "string", required: false },
      { in: "query", name: "artistName", type: "string", required: false },
    ],
    responses: {
      200: {
        description: "A list of fundraisers",
        schema: {
          type: "object",
          properties: {
            results: { type: "array", items: { type: "object" } },
            total: { type: "number" },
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
