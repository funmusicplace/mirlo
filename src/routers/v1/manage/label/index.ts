import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";

import { assertLoggedIn } from "../../../../auth/getLoggedInUser";
import { userAuthenticated } from "../../../../auth/passport";
import { serializeProfile } from "../../../../serializers/artist";
import { singleInclude } from "../../../../utils/artist";
import { trackGroupPublishedObject } from "../../../../utils/trackGroup";

export default function () {
  const operations = {
    GET: [userAuthenticated, GET],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    assertLoggedIn(req);
    const user = req.user;

    try {
      const artists = await prisma.artistLabel.findMany({
        where: {
          labelUserId: user.id,
          artist: { deletedAt: null },
        },
        orderBy: [{ orderIndex: { sort: "asc", nulls: "last" } }],
        include: {
          artist: {
            include: {
              ...singleInclude(),
              _count: {
                select: {
                  trackGroups: {
                    where: { ...trackGroupPublishedObject(), isPublic: true },
                  },
                },
              },
            },
          },
        } as any,
      });

      return res.json({
        results: artists.map((artist) => ({
          ...artist,
          artist: serializeProfile(artist.artist),
          labelId: artist.labelUserId,
        })),
      });
    } catch (e) {
      next(e);
    }
  }

  GET.apiDoc = {
    summary: "Returns artist information that is associated with the label",
    responses: {
      200: {
        description: "all artists associated with the label",
        schema: {
          $ref: "#/definitions/Artist",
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
