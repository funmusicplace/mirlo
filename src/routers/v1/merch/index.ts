import prisma from "@mirlo/prisma";
import { Prisma } from "@mirlo/prisma/client";
import { NextFunction, Request, Response } from "express";

import { serializeMerch } from "../../../serializers/merch";
import { whereForVisibleProfile } from "../../../utils/artist";
import { merchImagesInclude } from "../../../utils/merch";

export default function () {
  const operations = {
    GET,
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    const { skip, take = 20, title } = req.query;

    try {
      const where: Prisma.MerchWhereInput = {
        isPublic: true,
        profile: whereForVisibleProfile(),
      };
      if (title && typeof title === "string") {
        where.title = { contains: title, mode: "insensitive" };
      }

      const [total, merch] = await Promise.all([
        prisma.merch.count({ where }),
        prisma.merch.findMany({
          where,
          skip: skip ? Number(skip) : undefined,
          take: Number(take),
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            title: true,
            urlSlug: true,
            minPrice: true,
            suggestedPrice: true,
            quantityRemaining: true,
            profileId: true,
            images: merchImagesInclude,
            profile: {
              select: {
                id: true,
                name: true,
                urlSlug: true,
                user: { select: { currency: true } },
              },
            },
          },
        }),
      ]);

      res.json({ results: merch.map((item) => serializeMerch(item)), total });
    } catch (e) {
      next(e);
    }
  }

  GET.apiDoc = {
    summary: "Returns public merch, optionally filtered by title",
    parameters: [
      { in: "query", name: "skip", type: "number", required: false },
      { in: "query", name: "take", type: "number", required: false },
      { in: "query", name: "title", type: "string", required: false },
    ],
    responses: {
      200: {
        description: "A list of merch",
        schema: { type: "array", items: { $ref: "#/definitions/Merch" } },
      },
      default: {
        description: "An error occurred",
        schema: { additionalProperties: true },
      },
    },
  };

  return operations;
}
