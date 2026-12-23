import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";

import { userLoggedInWithoutRedirect } from "../../../../auth/passport";
import { processSingleTrackGroup } from "../../../../serializers/trackGroup";
import { canUserEditProfile } from "../../../../utils/artist";
import { payeePayments } from "../../../../utils/payments/payee";
import { minimumPledge } from "../../../../utils/stripe/currency";
import {
  findTrackGroupIdForSlug,
  trackGroupSingleInclude,
  whereForVisibleTrackGroup,
} from "../../../../utils/trackGroup";

export default function () {
  const operations = {
    GET: [userLoggedInWithoutRedirect, GET],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    let { id }: { id?: string } = req.params;
    const loggedInUser = req.user;

    const { artistId: profileId }: { artistId?: string } = req.query as {
      artistId?: string;
    };
    if (!id) {
      return res.status(400);
    }

    try {
      const actualId = await findTrackGroupIdForSlug(id, profileId);
      let trackGroup;

      if (actualId && typeof actualId === "number") {
        trackGroup = await prisma.trackGroup.findFirst({
          where: {
            id: actualId,
            ...(loggedInUser?.isAdmin
              ? {}
              : {
                  isHiddenTrackGroupForSongDrafts: false,
                  ...whereForVisibleTrackGroup(),
                }),
          },
          include: {
            ...trackGroupSingleInclude({
              loggedInUserId: loggedInUser?.id,
            }),
          },
        });
      }

      const isPublished =
        trackGroup?.publishedAt && trackGroup.publishedAt < new Date();

      const canEdit = trackGroup
        ? await canUserEditProfile(trackGroup.profileId, loggedInUser)
        : false;

      if (trackGroup && !isPublished && !canEdit) {
        trackGroup = null;
      }

      if (!trackGroup) {
        res
          .status(404)
          .json({ error: `TrackGroup with id ${actualId} not found` });
        return next();
      }
      const result = processSingleTrackGroup(trackGroup, {
        loggedInUserId: loggedInUser?.id,
        canEdit,
      });
      res.json({
        result: {
          ...result,
          payments: payeePayments({
            profile: trackGroup.profile,
            releasePaymentToUser: trackGroup.paymentToUser,
          }),
          ...(result.fundraiser
            ? {
                fundraiser: {
                  ...result.fundraiser,
                  minPledge: minimumPledge(
                    result.fundraiser.minPledge,
                    result.currency
                  ),
                },
              }
            : {}),
        },
      });
    } catch (e) {
      next(e);
    }
  }

  GET.apiDoc = {
    summary: "Returns TrackGroup information",
    parameters: [
      {
        in: "path",
        name: "id",
        required: true,
        type: "string",
      },
      {
        in: "query",
        name: "artistId",
        required: false,
        type: "string",
        description:
          "Artist urlSlug to look up release by urlSlug instead of ID",
      },
    ],
    responses: {
      200: {
        description: "A trackGroup matching the id",
        schema: {
          $ref: "#/definitions/TrackGroup",
        },
      },
      404: {
        description: "TrackGroup not found",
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
