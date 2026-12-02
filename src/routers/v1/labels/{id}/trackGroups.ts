import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";

import { userLoggedInWithoutRedirect } from "../../../../auth/passport";
import { processSingleTrackGroup } from "../../../../serializers/trackGroup";
import {
  findProfileIdForURLSlug,
  whereForAllProfilesUserCanEdit,
} from "../../../../utils/artist";
import { trackGroupArtistsInclude } from "../../../../utils/releaseArtists";
import {
  subscriptionTierReleasesCount,
  whereForPublishedTrackGroups,
} from "../../../../utils/trackGroup";

export default function () {
  const operations = {
    GET: [userLoggedInWithoutRedirect, GET],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    const { id }: { id?: string } = req.params;
    const { excludeArtistId }: { excludeArtistId?: string } = req.query;
    const loggedInUser = req.user;

    try {
      const artistId = await findProfileIdForURLSlug(id);
      const labelProfile = await prisma.profile.findFirst({
        where: {
          id: artistId,
          isLabelProfile: true,
          deletedAt: null,
          user: { isLabelAccount: true, deletedAt: null },
        },
      });

      if (!labelProfile) {
        return res.status(404).json({ error: "Label not found" });
      }

      const canManage =
        !!loggedInUser &&
        (await prisma.profile.findFirst({
          where: {
            id: artistId,
            enabled: true,
            ...whereForAllProfilesUserCanEdit(loggedInUser.id),
          },
          select: { id: true },
        })) !== null;

      const where = whereForPublishedTrackGroups({ includePrivate: canManage });

      if (excludeArtistId) {
        where.profileId = { not: Number(excludeArtistId) };
      }

      const trackGroups = await prisma.trackGroup.findMany({
        where: {
          ...where,
          OR: [
            { paymentToUserId: labelProfile?.userId },
            { profileId: artistId },
          ],
        },
        include: {
          cover: true,
          tracks: { orderBy: { order: "asc" }, where: { deletedAt: null } },
          trackGroupArtists: trackGroupArtistsInclude,
          _count: subscriptionTierReleasesCount,
          profile: {
            select: {
              name: true,
              urlSlug: true,
              id: true,
              userId: true,
              user: { select: { currency: true } },
            },
          },
        },
        orderBy: {
          releaseDate: "desc",
        },
      });
      res.json({
        results: trackGroups.map((tg) =>
          processSingleTrackGroup(tg, { loggedInUserId: loggedInUser?.id })
        ),
      });
    } catch (e) {
      next(e);
    }
  }

  GET.apiDoc = {
    summary: "Returns label information",
    parameters: [
      {
        in: "path",
        name: "id",
        required: true,
        type: "string",
      },
    ],
    responses: {
      200: {
        description: "A label that matches the id",
        schema: {
          $ref: "#/definitions/User",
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
