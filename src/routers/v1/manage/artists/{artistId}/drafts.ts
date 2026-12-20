import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";

import { assertLoggedIn } from "../../../../../auth/getLoggedInUser";
import {
  canUserPublish,
  requireProfileCapability,
  profileBelongsToLoggedInUser,
  userAuthenticated,
} from "../../../../../auth/passport";
import { processSingleTrackGroup } from "../../../../../serializers/trackGroup";
import { deleteProfile } from "../../../../../utils/artist";
import { trackGroupArtistsInclude } from "../../../../../utils/releaseArtists";

type Params = {
  artistId: string;
};

export default function () {
  const operations = {
    GET: [
      userAuthenticated,
      profileBelongsToLoggedInUser,
      requireProfileCapability("releases"),
      canUserPublish,
      GET,
    ],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    const { artistId: profileId } = req.params as unknown as Params;

    try {
      let draftAlbum = await prisma.trackGroup.findFirst({
        where: {
          isHiddenTrackGroupForSongDrafts: true,
          profileId: Number(profileId),
        },
        include: {
          tracks: {
            orderBy: {
              order: "asc",
            },
          },
          trackGroupArtists: trackGroupArtistsInclude,
          profile: true,
        },
      });

      if (!draftAlbum) {
        draftAlbum = await prisma.trackGroup.create({
          data: {
            isHiddenTrackGroupForSongDrafts: true,
            urlSlug: "hidden-draft-album",
            profileId: Number(profileId),
          },
          include: {
            tracks: {
              orderBy: {
                order: "asc",
              },
            },
            trackGroupArtists: trackGroupArtistsInclude,
            profile: true,
          },
        });
      }

      return res.json({
        result: processSingleTrackGroup(draftAlbum),
      });
    } catch (error) {
      next(error);
    }
  }

  GET.apiDoc = {
    summary: "Returns artist drafts album",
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
        description: "An TrackGroup that is the artists drafts album",
        schema: {
          $ref: "#/definitions/TrackGroup",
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
    const { artistId: profileId } = req.params as unknown as Params;
    assertLoggedIn(req);
    const user = req.user;

    try {
      await deleteProfile(Number(user.id), Number(profileId));
    } catch (e) {
      return next(e);
    }
    res.json({ message: "Success" });
  }

  DELETE.apiDoc = {
    summary: "Deletes an Artist belonging to a user",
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
