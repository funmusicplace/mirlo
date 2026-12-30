import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";

import { assertLoggedIn } from "../../../../../../../auth/getLoggedInUser";
import {
  profileBelongsToLoggedInUser,
  userAuthenticated,
  userOrAppAuthenticated,
  requireProfileCapability,
} from "../../../../../../../auth/passport";
import { serializeProfileSubscriptionTier } from "../../../../../../../serializers/profileSubscriptionTier";
import { AppError } from "../../../../../../../utils/error";
import { doesSubscriptionTierBelongToUser } from "../../../../../../../utils/ownership";
import { normalizeDiscountPercent } from "../../../../../../../utils/purchasing";
import { getSiteSettings } from "../../../../../../../utils/settings";
import {
  activeTierSubscriptionWhere,
  generateUniqueTierSlug,
  parseMaxSubscribers,
} from "../../../../../../../utils/subscriptionTier";

const assertTierHasNoMerch = async (tierId: number) => {
  const merchCount = await prisma.subscriptionTierMerch.count({
    where: { tierId, merch: { deletedAt: null } },
  });
  if (merchCount > 0) {
    throw new AppError({
      httpCode: 400,
      description:
        "Remove this tier's merch before turning off collecting addresses",
    });
  }
};

export default function () {
  const operations = {
    PUT: [
      userOrAppAuthenticated,
      profileBelongsToLoggedInUser,
      requireProfileCapability("support"),
      PUT,
    ],
    DELETE: [userOrAppAuthenticated, profileBelongsToLoggedInUser, DELETE],
    GET: [userAuthenticated, profileBelongsToLoggedInUser, GET],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    const { subscriptionTierId } = req.params;
    assertLoggedIn(req);
    const user = req.user;

    try {
      const subscriptionTier = await doesSubscriptionTierBelongToUser(
        Number(subscriptionTierId),
        req.params.artistId,
        user
      );

      if (!subscriptionTier) {
        return res.json({ result: null });
      }

      const subscriberCount = await prisma.profileUserSubscription.count({
        where: {
          profileSubscriptionTierId: subscriptionTier.id,
          ...activeTierSubscriptionWhere,
        },
      });

      return res.json({
        result: {
          ...serializeProfileSubscriptionTier(subscriptionTier),
          subscriberCount,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  GET.apiDoc = {
    summary: "Returns artist subscription tier for id",
    parameters: [
      {
        in: "path",
        name: "artistId",
        required: true,
        type: "string",
      },
    ],
    responses: {
      200: {
        description: "An subscription tier that is the artists drafts album",
      },
      default: {
        description: "An error occurred",
        schema: {
          additionalProperties: true,
        },
      },
    },
  };

  async function PUT(req: Request, res: Response, next: NextFunction) {
    const { subscriptionTierId } = req.params;
    assertLoggedIn(req);
    const user = req.user;

    try {
      const subscriptionTier = await doesSubscriptionTierBelongToUser(
        Number(subscriptionTierId),
        req.params.artistId,
        user
      );

      const artist = await prisma.profile.findFirst({
        where: { id: subscriptionTier?.profileId },
        select: { defaultPlatformFee: true },
      });

      if (!subscriptionTier) {
        res.status(400).json({
          error: "Subscription must belong to user",
        });
        return next();
      }

      if (req.body.imageId) {
        const image = await prisma.image.findFirst({
          where: {
            id: req.body.imageId,
            profileId: subscriptionTier.profileId,
          },
        });
        if (!image) {
          throw new AppError({ httpCode: 404, description: "Image not found" });
        }
      }

      if (req.body.collectAddress === false) {
        await assertTierHasNoMerch(subscriptionTier.id);
      }

      const nameChanged =
        typeof req.body.name === "string" &&
        req.body.name !== subscriptionTier.name;
      const urlSlug =
        nameChanged || !subscriptionTier.urlSlug
          ? await generateUniqueTierSlug(
              subscriptionTier.profileId,
              req.body.name ?? subscriptionTier.name,
              subscriptionTier.id
            )
          : undefined;

      const updatedTier = await prisma.profileSubscriptionTier.update({
        where: { id: Number(subscriptionTierId) },
        data: {
          name: req.body.name,
          urlSlug,
          description: req.body.description,
          allowVariable: req.body.allowVariable,
          interval: req.body.interval ?? "MONTH",
          collectAddress: req.body.collectAddress,
          maxSubscribers: parseMaxSubscribers(req.body.maxSubscribers),
          platformPercent:
            Number(req.body.platformPercent) ??
            artist?.defaultPlatformFee ??
            (await getSiteSettings()).platformPercent,
          // TODO: make sure minAmount is alphanumeric
          minAmount: +req.body.minAmount,
          autoPurchaseAlbums: !!req.body.autoPurchaseAlbums,
          hiddenAt:
            req.body.isHidden === undefined
              ? undefined
              : req.body.isHidden
                ? (subscriptionTier.hiddenAt ?? new Date())
                : null,
          digitalDiscountPercent: normalizeDiscountPercent(
            req.body.digitalDiscountPercent
          ),
          merchDiscountPercent: normalizeDiscountPercent(
            req.body.merchDiscountPercent
          ),
        },
      });

      if (req.body.imageId) {
        await prisma.subscriptionTierImage.deleteMany({
          where: {
            tierId: updatedTier.id,
          },
        });
        await prisma.subscriptionTierImage.create({
          data: {
            imageId: req.body.imageId,
            tierId: updatedTier.id,
          },
        });
      }

      res.json({
        result: serializeProfileSubscriptionTier(updatedTier),
      });
    } catch (error) {
      next(error);
    }
  }

  PUT.apiDoc = {
    summary: "Updates a subscription tier belonging to a user",
    parameters: [
      {
        in: "path",
        name: "subscriptionTierId",
        required: true,
        type: "string",
      },
      {
        in: "body",
        name: "subscription",
        schema: {
          $ref: "#/definitions/ArtistSubscriptionTierUpdate",
        },
      },
    ],
    responses: {
      200: {
        description: "Updated subscription",
        schema: {
          $ref: "#/definitions/ArtistSubscriptionTierResult",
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

  async function DELETE(req: Request, res: Response, next: NextFunction) {
    try {
      const { subscriptionTierId } = req.params;
      assertLoggedIn(req);
      const user = req.user;

      const tier = await doesSubscriptionTierBelongToUser(
        Number(subscriptionTierId),
        req.params.artistId,
        user
      );

      if (!tier) {
        res.status(400).json({
          error: "ArtistSubscriptionTier must belong to user",
        });
        return next();
      }

      if (tier.isDefaultTier) {
        res.status(400).json({
          error: "Can't delete the default tier",
        });
        return next();
      }
      await prisma.profileSubscriptionTier.delete({
        where: {
          id: Number(subscriptionTierId),
        },
      });
      res.json({ message: "Success" });
    } catch (e) {
      next(e);
    }
  }

  DELETE.apiDoc = {
    summary: "Deletes a ArtistSubscriptionTier",
    parameters: [
      {
        in: "path",
        name: "subscriptionTierId",
        required: true,
        type: "string",
      },
      {
        in: "path",
        name: "artistId",
        required: true,
        type: "string",
      },
    ],
    responses: {
      200: {
        description: "Delete success",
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
