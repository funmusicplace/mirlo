import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";

import {
  calculateCatalogueFloorPrice,
  countCataloguePurchasableTrackGroups,
} from "../../../../utils/catalogue";
import { AppError } from "../../../../utils/error";

type Params = {
  id: string;
};

export default function () {
  const operations = {
    GET: [GET],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    const { id: profileId } = req.params as unknown as Params;
    try {
      const profile = await prisma.profile.findFirst({
        where: {
          id: Number(profileId),
        },
      });

      if (!profile) {
        throw new AppError({
          httpCode: 404,
          description: `Artist with ID ${profileId} not found`,
        });
      }

      const [price, releaseCount] = await Promise.all([
        calculateCatalogueFloorPrice(profile),
        countCataloguePurchasableTrackGroups(profile),
      ]);

      res.status(200).json({
        result: { price, releaseCount },
      });
    } catch (e) {
      next(e);
    }
  }

  GET.apiDoc = {
    summary:
      "Get the current price to buy an artist's entire catalogue, recalculated live",
    parameters: [
      {
        in: "path",
        name: "id",
        required: true,
        type: "number",
      },
    ],
    responses: {
      200: {
        description:
          "The catalogue offer for this artist. price is the current price in cents: it defaults to the summed minPrice of all purchasable releases if the artist hasn't configured a discount, and is 0 if there's nothing purchasable. releaseCount is the number of releases the catalogue currently includes.",
        schema: {
          type: "object",
          properties: {
            result: {
              type: "object",
              properties: {
                price: { type: "integer" },
                releaseCount: { type: "integer" },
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
