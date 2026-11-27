import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";

import { userLoggedInWithoutRedirect } from "../../../../auth/passport";
import { processSingleTrack } from "../../../../serializers/track";
import { AppError } from "../../../../utils/error";
import { trackGroupArtistsInclude } from "../../../../utils/releaseArtists";
import { whereForTrackGroupVisibleTo } from "../../../../utils/trackGroup";

export default function () {
  const operations = {
    GET: [userLoggedInWithoutRedirect, GET],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    const { id }: { id?: string } = req.params;
    const loggedInUser = req.user;
    try {
      const track = await prisma.track.findFirst({
        where: {
          id: Number(id),
          trackGroup: whereForTrackGroupVisibleTo(loggedInUser),
        },
        include: {
          trackGroup: {
            include: {
              _count: {
                select: { tracks: true },
              },
              profile: {
                include: {
                  avatar: true,
                },
              },
              cover: true,
              trackGroupArtists: trackGroupArtistsInclude,
              ...(loggedInUser
                ? {
                    userTrackGroupPurchases: {
                      where: { userId: loggedInUser.id },
                      select: {
                        userId: true,
                      },
                    },
                  }
                : {}),
            },
          },
          trackArtists: true,
          audio: true,
          image: true,
          ...(loggedInUser
            ? {
                userTrackPurchases: {
                  where: { userId: loggedInUser.id },
                  select: {
                    userId: true,
                  },
                },
              }
            : {}),
        },
      });

      if (!track) {
        throw new AppError({ httpCode: 404, description: "Track not found" });
      }

      res.json({
        result: processSingleTrack(track, { loggedInUserId: loggedInUser?.id }),
      });
    } catch (e) {
      next(e);
    }
  }

  GET.apiDoc = {
    summary: "Returns track information",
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
        description: "A track that matches the id",
        schema: {
          $ref: "#/definitions/Track",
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
