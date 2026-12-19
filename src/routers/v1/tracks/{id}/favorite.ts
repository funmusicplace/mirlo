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
    const { favorite } = req.body as { favorite: boolean };
    assertLoggedIn(req);

    try {
      const trackId = Number(id);
      if (favorite) {
        const track = await prisma.track.findFirst({
          where: {
            id: trackId,
            trackGroup: whereForTrackGroupVisibleTo(req.user),
          },
        });
        if (!track) {
          throw new AppError({
            httpCode: 404,
            description: "Track does not exist",
          });
        }
      }

      await setWishlisted(req.user.id, { trackId }, favorite);

      res.status(200).json({ message: "Success" });
    } catch (e) {
      next(e);
    }
  }

  POST.apiDoc = {
    summary: "Favorite a Track",
    parameters: [
      {
        in: "path",
        name: "id",
        required: true,
        type: "number",
      },
      {
        in: "body",
        name: "favorite",
        schema: {
          type: "object",
          required: ["favorite"],
          properties: {
            favorite: {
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
        description: "Track does not exist",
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
