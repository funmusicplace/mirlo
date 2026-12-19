import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";

import { assertLoggedIn } from "../../../../auth/getLoggedInUser";
import { userOrAppAuthenticated } from "../../../../auth/passport";
import { AppError } from "../../../../utils/error";
import { whereForTrackGroupVisibleTo } from "../../../../utils/trackGroup";
import { setWishlisted } from "../../../../utils/wishlist";

type Params = {
  id: string;
};

export default function () {
  const operations = {
    POST: [userOrAppAuthenticated, POST],
  };

  async function POST(req: Request, res: Response, next: NextFunction) {
    const { id } = req.params as unknown as Params;
    const { wishlist } = req.body as { wishlist: boolean };
    assertLoggedIn(req);

    try {
      const trackGroupId = Number(id);
      if (wishlist) {
        const trackGroup = await prisma.trackGroup.findFirst({
          where: { id: trackGroupId, ...whereForTrackGroupVisibleTo(req.user) },
        });
        if (!trackGroup) {
          throw new AppError({
            httpCode: 404,
            description: "Release does not exist",
          });
        }
      }

      await setWishlisted(req.user.id, { trackGroupId }, wishlist);

      res.status(200).json({ message: "Success" });
    } catch (e) {
      next(e);
    }
  }

  POST.apiDoc = {
    summary: "Wishlist a TrackGroup",
    parameters: [
      {
        in: "path",
        name: "id",
        required: true,
        type: "number",
      },
      {
        in: "body",
        name: "wishlist",
        schema: {
          type: "object",
          required: ["wishlist"],
          properties: {
            wishlist: {
              type: "boolean",
            },
          },
        },
      },
    ],
    responses: {
      200: {
        description: "Wishlist updated",
      },
      404: {
        description: "Release does not exist",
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
