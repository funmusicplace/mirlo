import prisma from "@mirlo/prisma";
import { Prisma } from "@mirlo/prisma/client";
import { NextFunction, Request, Response } from "express";

import { serializeFundraiser } from "../../../serializers/fundraiser";
import { whereForVisibleProfile } from "../../../utils/artist";
import { publicFundraiserImagesInclude } from "../../../utils/fundraiser";

export default function () {
  const operations = {
    GET,
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    const { skip, take = 20, name } = req.query;

    try {
      const where: Prisma.FundraiserWhereInput = {
        isPublic: true,
        status: "ACTIVE",
        profile: whereForVisibleProfile(),
      };
      if (name && typeof name === "string") {
        where.name = { contains: name, mode: "insensitive" };
      }

      const [total, fundraisers] = await Promise.all([
        prisma.fundraiser.count({ where }),
        prisma.fundraiser.findMany({
          where,
          skip: skip ? Number(skip) : undefined,
          take: Number(take),
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            name: true,
            urlSlug: true,
            goalAmount: true,
            endDate: true,
            status: true,
            profileId: true,
            images: publicFundraiserImagesInclude,
            profile: { select: { id: true, name: true, urlSlug: true } },
          },
        }),
      ]);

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
    summary: "Returns active public fundraisers, optionally filtered by name",
    parameters: [
      { in: "query", name: "skip", type: "number", required: false },
      { in: "query", name: "take", type: "number", required: false },
      { in: "query", name: "name", type: "string", required: false },
    ],
    responses: {
      200: { description: "A list of fundraisers" },
      default: {
        description: "An error occurred",
        schema: { additionalProperties: true },
      },
    },
  };

  return operations;
}
