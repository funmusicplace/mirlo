import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";

import { assertLoggedIn } from "../../../../../../auth/getLoggedInUser";
import {
  profileBelongsToLoggedInUser,
  profileIsNotListenerProfile,
  canUserCreateArtistContent,
  userAuthenticated,
  userOrAppAuthenticated,
} from "../../../../../../auth/passport";
import { serializeProfileSubscriptionTier } from "../../../../../../serializers/profileSubscriptionTier";
import { getPlatformFeeForProfile } from "../../../../../../utils/artist";
import { AppError } from "../../../../../../utils/error";
import { normalizeDiscountPercent } from "../../../../../../utils/purchasing";
import {
  activeTierSubscriptionWhere,
  generateUniqueTierSlug,
  subscriptionTierOrderBy,
} from "../../../../../../utils/subscriptionTier";

type Params = {
  artistId: string;
  userId: string;
};

export default function () {
  const operations = {
    GET: [
      userAuthenticated,
      canUserCreateArtistContent,
      profileBelongsToLoggedInUser,
      GET,
    ],
    POST: [
      userOrAppAuthenticated,
      canUserCreateArtistContent,
      profileBelongsToLoggedInUser,
      profileIsNotListenerProfile,
      POST,
    ],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    const { artistId } = req.params as unknown as Params;
    const { includeDefault } = req.query as { includeDefault?: boolean };

    try {
      const subscriptions = await prisma.profileSubscriptionTier.findMany({
        where: {
          profileId: Number(artistId),
          ...(includeDefault ? {} : { isDefaultTier: false }),
        },
        orderBy: subscriptionTierOrderBy,
        include: {
          _count: {
            select: {
              userSubscriptions: { where: activeTierSubscriptionWhere },
            },
          },
          images: {
            include: { image: true },
          },
          releases: {
            where: {
              trackGroup: {
                deletedAt: null,
              },
            },
            orderBy: [
              { order: { sort: "asc", nulls: "last" } },
              { trackGroup: { releaseDate: "desc" } },
            ],
            include: {
              trackGroup: {
                include: {
                  cover: true,
                  profile: true,
                },
              },
            },
          },
        },
      });

      res.status(200).json({
        results: subscriptions.map(({ _count, ...s }) => ({
          ...serializeProfileSubscriptionTier(s),
          subscriberCount: _count.userSubscriptions,
        })),
      });
    } catch (e) {
      next(e);
    }
  }

  async function POST(req: Request, res: Response, next: NextFunction) {
    const { artistId } = req.params as unknown as Params;
    assertLoggedIn(req);
    const user = req.user;

    try {
      const {
        name,
        description,
        minAmount,
        maxAmount,
        interval,
        collectAddress,
        allowVariable,
        defaultAmount,
        autoPurchaseAlbums,
        digitalDiscountPercent,
        merchDiscountPercent,
        imageId,
        isHidden,
      } = req.body;
      if (imageId) {
        const image = await prisma.image.findFirst({
          where: { id: imageId, profileId: Number(artistId) },
        });
        if (!image) {
          return next(
            new AppError({ httpCode: 404, description: "Image not found" })
          );
        }
      }
      const subscription = await prisma.profileSubscriptionTier.create({
        data: {
          name,
          urlSlug: await generateUniqueTierSlug(Number(artistId), name),
          profileId: Number(artistId),
          description,
          minAmount,
          collectAddress,
          maxAmount,
          interval,
          autoPurchaseAlbums,
          platformPercent: await getPlatformFeeForProfile(artistId),
          allowVariable,
          defaultAmount,
          digitalDiscountPercent: normalizeDiscountPercent(
            digitalDiscountPercent
          ),
          merchDiscountPercent: normalizeDiscountPercent(merchDiscountPercent),
          hiddenAt: isHidden ? new Date() : null,
        },
      });
      if (imageId) {
        await prisma.subscriptionTierImage.deleteMany({
          where: {
            tierId: subscription.id,
          },
        });
        await prisma.subscriptionTierImage.create({
          data: {
            imageId: imageId,
            tierId: subscription.id,
          },
        });
      }
      res.json({
        result: serializeProfileSubscriptionTier(subscription),
      });
    } catch (e) {
      res.status(500).json({
        error:
          "Something went wrong while trying to create a artistSubscriptionTier",
      });
    }
  }

  POST.apiDoc = {
    summary: "Creates a artistSubscriptionTier belonging to a user",
    parameters: [
      {
        in: "body",
        name: "subscription",
        schema: {
          $ref: "#/definitions/ArtistSubscriptionTierCreate",
        },
      },
    ],
    responses: {
      200: {
        description: "Created artistSubscriptionTier",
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

  return operations;
}
