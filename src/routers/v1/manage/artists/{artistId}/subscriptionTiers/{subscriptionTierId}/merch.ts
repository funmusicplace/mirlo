import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";

import { assertLoggedIn } from "../../../../../../../auth/getLoggedInUser";
import {
  profileBelongsToLoggedInUser,
  requireProfileCapability,
  userOrAppAuthenticated,
} from "../../../../../../../auth/passport";
import { AppError } from "../../../../../../../utils/error";
import { doesSubscriptionTierBelongToUser } from "../../../../../../../utils/ownership";

type Params = {
  artistId: string;
  subscriptionTierId: string;
};

const findTier = async (req: Request) => {
  assertLoggedIn(req);
  const { artistId, subscriptionTierId } = req.params as unknown as Params;
  const tier = await doesSubscriptionTierBelongToUser(
    Number(subscriptionTierId),
    artistId,
    req.user
  );
  if (!tier) {
    throw new AppError({
      httpCode: 404,
      description: "Subscription tier not found",
    });
  }
  return tier;
};

const tierIdParameter = {
  in: "path",
  name: "subscriptionTierId",
  required: true,
  type: "string",
};

const responses = (description: string) => ({
  200: { description, schema: { additionalProperties: true } },
  default: {
    description: "An error occurred",
    schema: { additionalProperties: true },
  },
});

export default function () {
  const operations = {
    POST: [
      userOrAppAuthenticated,
      profileBelongsToLoggedInUser,
      requireProfileCapability("support"),
      POST,
    ],
    DELETE: [
      userOrAppAuthenticated,
      profileBelongsToLoggedInUser,
      requireProfileCapability("support"),
      DELETE,
    ],
  };

  async function POST(req: Request, res: Response, next: NextFunction) {
    const { merchId } = req.body as { merchId: string };
    try {
      const tier = await findTier(req);
      if (!tier.collectAddress) {
        throw new AppError({
          httpCode: 400,
          description: "Turn on collecting addresses to add merch to a tier",
        });
      }
      const merch = await prisma.merch.findFirst({
        where: { id: merchId, profileId: tier.profileId },
        include: { optionTypes: true },
      });
      if (!merch) {
        throw new AppError({
          httpCode: 400,
          description: "Merch not found or does not belong to this artist",
        });
      }
      if (merch.optionTypes.length > 0) {
        throw new AppError({
          httpCode: 400,
          description: "Merch with options can't be a subscription reward",
        });
      }
      const result = await prisma.subscriptionTierMerch.upsert({
        where: { tierId_merchId: { tierId: tier.id, merchId } },
        update: {},
        create: { tierId: tier.id, merchId },
      });
      res.status(200).json({ result });
    } catch (e) {
      next(e);
    }
  }

  POST.apiDoc = {
    summary: "Add merch to a subscription tier",
    parameters: [
      tierIdParameter,
      {
        in: "body",
        name: "merch",
        required: true,
        schema: {
          type: "object",
          properties: { merchId: { type: "string" } },
          required: ["merchId"],
        },
      },
    ],
    responses: responses("Merch added to subscription tier"),
  };

  async function DELETE(req: Request, res: Response, next: NextFunction) {
    const { merchId } = req.query as { merchId: string };
    try {
      const tier = await findTier(req);
      await prisma.subscriptionTierMerch.deleteMany({
        where: { tierId: tier.id, merchId },
      });
      res.status(200).json({ message: "Merch removed from subscription tier" });
    } catch (e) {
      next(e);
    }
  }

  DELETE.apiDoc = {
    summary: "Remove merch from a subscription tier",
    parameters: [
      tierIdParameter,
      { in: "query", name: "merchId", required: true, type: "string" },
    ],
    responses: responses("Merch removed from subscription tier"),
  };

  return operations;
}
