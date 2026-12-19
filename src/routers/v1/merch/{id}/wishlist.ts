import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";
import { validate as uuidValidate } from "uuid";

import { assertLoggedIn } from "../../../../auth/getLoggedInUser";
import { userOrAppAuthenticated } from "../../../../auth/passport";
import { whereForVisibleProfile } from "../../../../utils/artist";
import { AppError } from "../../../../utils/error";
import { setWishlisted } from "../../../../utils/wishlist";

type Params = {
  id: string;
};

export default function () {
  const operations = {
    POST: [userOrAppAuthenticated, POST],
  };

  async function POST(req: Request, res: Response, next: NextFunction) {
    const { id: merchId } = req.params as unknown as Params;
    const { wishlist } = req.body as { wishlist: boolean };
    assertLoggedIn(req);
    const userId = req.user.id;

    try {
      const notFound = new AppError({
        httpCode: 404,
        description: "Merch item not found",
      });
      if (!uuidValidate(merchId)) {
        throw notFound;
      }

      if (wishlist) {
        const merch = await prisma.merch.findFirst({
          where: {
            id: merchId,
            isPublic: true,
            profile: whereForVisibleProfile(),
          },
        });
        if (!merch) {
          throw notFound;
        }
      }

      await setWishlisted(userId, { merchId }, wishlist);

      res.status(200).json({ message: "Success" });
    } catch (e) {
      next(e);
    }
  }

  POST.apiDoc = {
    summary: "Add or remove a merch item from the logged-in user's wishlist",
    parameters: [
      {
        in: "path",
        name: "id",
        required: true,
        type: "string",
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
        description: "Merch item not found",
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
