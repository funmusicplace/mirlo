import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";

import { assertLoggedIn } from "../../../../auth/getLoggedInUser";
import { userAuthenticated } from "../../../../auth/passport";
import { serializeWishlistItem } from "../../../../serializers/wishlist";
import { AppError } from "../../../../utils/error";
import {
  isOfWishlistType,
  whereForWishlistItems,
  wishlistItemInclude,
  WishlistType,
  wishlistTypes,
} from "../../../../utils/wishlist";

type Params = {
  userId: string;
};

export default function () {
  const operations = {
    GET: [userAuthenticated, GET],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    const { userId } = req.params as unknown as Params;
    const { type } = req.query as { type?: WishlistType };
    assertLoggedIn(req);

    try {
      if (Number(userId) !== req.user.id) {
        throw new AppError({ httpCode: 401, description: "Invalid route" });
      }

      const items = await prisma.userWishlistItem.findMany({
        where: whereForWishlistItems(req.user.id, type),
        include: wishlistItemInclude,
        orderBy: { createdAt: "desc" },
      });

      res.json({
        results: items
          .filter((item) => isOfWishlistType(item, type))
          .map((item) =>
            serializeWishlistItem(item, { loggedInUserId: req.user?.id })
          ),
      });
    } catch (e) {
      next(e);
    }
  }

  GET.apiDoc = {
    summary:
      "Returns the releases, tracks and merch on the logged-in user's wishlist, newest first",
    parameters: [
      {
        in: "path",
        name: "userId",
        required: true,
        type: "string",
      },
      {
        in: "query",
        name: "type",
        required: false,
        type: "string",
        enum: wishlistTypes,
        description:
          "Only return items of this type. track also returns wishlisted releases that have a single track",
      },
    ],
    responses: {
      200: {
        description:
          "Wishlist items. Exactly one of trackGroup, track and merch is set on each",
        schema: {
          type: "object",
          properties: {
            results: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  id: { type: "number" },
                  userId: { type: "number" },
                  createdAt: { type: "string" },
                  trackGroupId: { type: "number" },
                  trackId: { type: "number" },
                  merchId: { type: "string" },
                  trackGroup: { $ref: "#/definitions/TrackGroup" },
                  track: { $ref: "#/definitions/Track" },
                  merch: { $ref: "#/definitions/Merch" },
                },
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

  return operations;
}
