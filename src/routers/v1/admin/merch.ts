import prisma from "@mirlo/prisma";
import { Prisma } from "@mirlo/prisma/client";
import { NextFunction, Request, Response } from "express";

import { userAuthenticated, userHasPermission } from "../../../auth/passport";
import { serializeMerch } from "../../../serializers/merch";

export default function () {
  const operations = {
    GET: [userAuthenticated, userHasPermission("admin"), GET],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    const {
      skip: skipQuery,
      take,
      title,
      artistName,
    } = req.query as {
      skip?: string;
      take?: string;
      title?: string;
      artistName?: string;
    };

    try {
      const where: Prisma.MerchWhereInput = {};

      if (title && typeof title === "string") {
        where.title = { contains: title, mode: "insensitive" };
      }
      if (artistName && typeof artistName === "string") {
        where.profile = { name: { contains: artistName, mode: "insensitive" } };
      }

      const itemCount = await prisma.merch.count({ where });
      const merch = await prisma.merch.findMany({
        where,
        skip: skipQuery ? Number(skipQuery) : undefined,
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
        results: merch.map((item) => serializeMerch(item)),
        total: itemCount,
      });
    } catch (e) {
      next(e);
    }
  }

  GET.apiDoc = {
    summary: "Returns all merch",
    parameters: [
      { in: "query", name: "skip", type: "number", required: false },
      { in: "query", name: "take", type: "number", required: false },
      { in: "query", name: "title", type: "string", required: false },
      { in: "query", name: "artistName", type: "string", required: false },
    ],
    responses: {
      200: {
        description: "A list of merch",
        schema: {
          type: "array",
          items: {
            $ref: "#/definitions/Merch",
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
