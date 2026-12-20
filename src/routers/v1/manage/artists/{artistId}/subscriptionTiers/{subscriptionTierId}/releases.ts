import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";

import { assertLoggedIn } from "../../../../../../../auth/getLoggedInUser";
import {
  profileBelongsToLoggedInUser,
  userAuthenticated,
  userOrAppAuthenticated,
  requireProfileCapability,
} from "../../../../../../../auth/passport";
import { processSingleTrackGroup } from "../../../../../../../serializers/trackGroup";
import { whereForAllProfilesUserCanAddReleasesFor } from "../../../../../../../utils/artist";
import { AppError } from "../../../../../../../utils/error";
import { doesSubscriptionTierBelongToUser } from "../../../../../../../utils/ownership";
import { trackGroupArtistsInclude } from "../../../../../../../utils/releaseArtists";
import { grantReleaseToExistingSubscribers } from "../../../../../../../utils/subscriptionTier";
import { subscriptionTierReleasesCount } from "../../../../../../../utils/trackGroup";

type Params = {
  profileId: string;
  subscriptionTierId: string;
};

type QueryParams = {
  trackGroupId: string;
};

export default function () {
  const operations = {
    GET: [userAuthenticated, profileBelongsToLoggedInUser, GET],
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

  async function GET(req: Request, res: Response, next: NextFunction) {
    const { subscriptionTierId } = req.params as unknown as Params;
    assertLoggedIn(req);
    const user = req.user;

    try {
      const subscriptionTier = await doesSubscriptionTierBelongToUser(
        Number(subscriptionTierId),
        req.params.artistId,
        user
      );

      if (!subscriptionTier) {
        throw new AppError({
          httpCode: 404,
          description: "Subscription tier not found",
        });
      }

      const releases = await prisma.subscriptionTierRelease.findMany({
        where: {
          tierId: Number(subscriptionTierId),
          trackGroup: {
            deletedAt: null,
          },
        },
        include: {
          trackGroup: {
            include: {
              cover: true,
              profile: true,
              _count: subscriptionTierReleasesCount,
              trackGroupArtists: trackGroupArtistsInclude,
            },
          },
        },
        orderBy: [
          { order: { sort: "asc", nulls: "last" } },
          { trackGroup: { releaseDate: "desc" } },
        ],
      });

      res.status(200).json({
        results: releases.map((release) => ({
          ...release,
          trackGroup: processSingleTrackGroup(release.trackGroup),
        })),
      });
    } catch (e) {
      next(e);
    }
  }

  GET.apiDoc = {
    summary: "Get releases for a subscription tier",
    parameters: [
      {
        in: "path",
        name: "subscriptionTierId",
        required: true,
        type: "string",
      },
    ],
    responses: {
      200: {
        description: "List of releases for the subscription tier",
        schema: {
          type: "array",
          items: {
            additionalProperties: true,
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

  async function POST(req: Request, res: Response, next: NextFunction) {
    const { subscriptionTierId } = req.params as unknown as Params;
    assertLoggedIn(req);
    const user = req.user;
    const { trackGroupId } = req.body;

    try {
      const subscriptionTier = await doesSubscriptionTierBelongToUser(
        Number(subscriptionTierId),
        req.params.artistId,
        user
      );

      if (!subscriptionTier) {
        throw new AppError({
          httpCode: 404,
          description: "Subscription tier not found",
        });
      }

      const trackGroup = await prisma.trackGroup.findFirst({
        where: {
          id: Number(trackGroupId),
          OR: [
            { profileId: subscriptionTier.profileId },
            { profile: whereForAllProfilesUserCanAddReleasesFor(user.id) },
            { paymentToUserId: user.id },
          ],
        },
      });

      if (!trackGroup) {
        throw new AppError({
          httpCode: 400,
          description:
            "Track group not found or does not belong to this artist",
        });
      }

      const existingRelease = await prisma.subscriptionTierRelease.findUnique({
        where: {
          tierId_trackGroupId: {
            tierId: Number(subscriptionTierId),
            trackGroupId: Number(trackGroupId),
          },
        },
      });

      if (existingRelease) {
        throw new AppError({
          httpCode: 400,
          description:
            "This release is already added to this subscription tier",
        });
      }

      const release = await prisma.$transaction(async (tx) => {
        await tx.subscriptionTierRelease.updateMany({
          where: { tierId: Number(subscriptionTierId) },
          data: { order: { increment: 1 } },
        });

        const release = await tx.subscriptionTierRelease.create({
          data: {
            tierId: Number(subscriptionTierId),
            trackGroupId: Number(trackGroupId),
            order: 1,
          },
          include: {
            trackGroup: {
              include: {
                cover: true,
                profile: true,
                _count: subscriptionTierReleasesCount,
                trackGroupArtists: trackGroupArtistsInclude,
              },
            },
          },
        });

        await grantReleaseToExistingSubscribers(
          {
            tierId: Number(subscriptionTierId),
            trackGroupId: Number(trackGroupId),
          },
          tx
        );

        return release;
      });

      res.status(201).json({
        result: {
          ...release,
          trackGroup: processSingleTrackGroup(release.trackGroup),
        },
      });
    } catch (e) {
      next(e);
    }
  }

  POST.apiDoc = {
    summary: "Add a release to a subscription tier",
    parameters: [
      {
        in: "path",
        name: "subscriptionTierId",
        required: true,
        type: "string",
      },
      {
        in: "body",
        name: "release",
        required: true,
        schema: {
          type: "object",
          properties: {
            trackGroupId: {
              type: "integer",
              description: "ID of the track group (album) to add",
            },
          },
          required: ["trackGroupId"],
        },
      },
    ],
    responses: {
      201: {
        description: "Release added to subscription tier",
        schema: {
          additionalProperties: true,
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
    const { subscriptionTierId } = req.params as unknown as Params;
    const { trackGroupId } = req.query as unknown as QueryParams;
    assertLoggedIn(req);
    const user = req.user;

    try {
      const subscriptionTier = await doesSubscriptionTierBelongToUser(
        Number(subscriptionTierId),
        req.params.artistId,
        user
      );

      if (!subscriptionTier) {
        throw new AppError({
          httpCode: 404,
          description: "Subscription tier not found",
        });
      }

      const release = await prisma.subscriptionTierRelease.findUnique({
        where: {
          tierId_trackGroupId: {
            tierId: Number(subscriptionTierId),
            trackGroupId: Number(trackGroupId),
          },
        },
      });

      if (!release) {
        throw new AppError({
          httpCode: 404,
          description: "Release not found in this subscription tier",
        });
      }

      await prisma.subscriptionTierRelease.delete({
        where: {
          tierId_trackGroupId: {
            tierId: Number(subscriptionTierId),
            trackGroupId: Number(trackGroupId),
          },
        },
      });

      res.json({ message: "Release removed from subscription tier" });
    } catch (e) {
      next(e);
    }
  }

  DELETE.apiDoc = {
    summary: "Remove a release from a subscription tier",
    parameters: [
      {
        in: "path",
        name: "subscriptionTierId",
        required: true,
        type: "string",
      },
      {
        in: "query",
        name: "trackGroupId",
        required: true,
        type: "string",
      },
    ],
    responses: {
      200: {
        description: "Release removed successfully",
        schema: {
          additionalProperties: true,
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
