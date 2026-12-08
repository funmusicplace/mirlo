import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";

import { assertLoggedIn } from "../../../../../auth/getLoggedInUser";
import {
  profileBelongsToLoggedInUser,
  profileIsNotListenerProfile,
  canUserCreateArtistContent,
  userAuthenticated,
  userOrAppAuthenticated,
} from "../../../../../auth/passport";
import { processSingleTrackGroup } from "../../../../../serializers/trackGroup";
import {
  getPlatformFeeForProfile,
  whereForAllProfilesUserCanAddReleasesFor,
} from "../../../../../utils/artist";
import { AppError } from "../../../../../utils/error";
import { importRecordData } from "../../../../../utils/importRecord";
import { trackGroupArtistsInclude } from "../../../../../utils/releaseArtists";
import {
  alreadyReleasedData,
  findFreeTrackGroupSlug,
  isTrackGroupSlugTaken,
} from "../../../../../utils/trackGroup";

const slugForNewRelease = async (
  urlSlug: string,
  profileId: number,
  isImported: boolean
) => {
  if (!(await isTrackGroupSlugTaken(urlSlug, profileId))) {
    return urlSlug;
  }
  return isImported ? findFreeTrackGroupSlug(urlSlug, profileId) : null;
};

export default function () {
  const operations = {
    GET: [userAuthenticated, profileBelongsToLoggedInUser, GET],
    POST: [
      userOrAppAuthenticated,
      profileBelongsToLoggedInUser,
      profileIsNotListenerProfile,
      canUserCreateArtistContent,
      POST,
    ],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    const { artistId } = req.params;
    const { includeLabelReleases } = req.query;
    assertLoggedIn(req);
    const loggedInUser = req.user;

    try {
      const results = await prisma.trackGroup.findMany({
        where: {
          isHiddenTrackGroupForSongDrafts: false,
          deletedAt: null,
          ...(includeLabelReleases === "true"
            ? {
                OR: [
                  {
                    profile: whereForAllProfilesUserCanAddReleasesFor(
                      loggedInUser.id
                    ),
                  },
                  { paymentToUserId: loggedInUser.id },
                ],
              }
            : { profileId: Number(artistId) }),
        },
        orderBy: {
          releaseDate: "desc",
        },
        include: {
          tracks: {
            where: {
              deletedAt: null,
            },
            include: {
              audio: true,
            },
          },
          profile: { include: { user: { select: { currency: true } } } },
          cover: true,
          trackGroupArtists: trackGroupArtistsInclude,
        },
      });

      res.json({
        results: results.map((tg) =>
          processSingleTrackGroup(tg, {
            loggedInUserId: req.user?.id,
          })
        ),
      });
    } catch (e) {
      next(e);
    }
  }

  GET.apiDoc = {
    summary: "Get all trackgroups belonging to a user",
    parameters: [
      {
        in: "query",
        name: "artistId",
        type: "number",
      },
    ],
    responses: {
      200: {
        description: "Created trackgroup",
        schema: {
          type: "array",
          items: {
            $ref: "#/definitions/TrackGroup",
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
    const {
      title,
      about,
      releaseDate,
      publishedAt,
      credits,
      type,
      minPrice,
      suggestedPrice,
      urlSlug,
      importOrigin,
      alreadyReleased,
    } = req.body;
    const artistId = Number(req.params.artistId);
    assertLoggedIn(req);
    const user = req.user;

    if (!urlSlug) {
      return res.status(400).json({
        error: "Argument `urlSlug` is missing.",
      });
    }

    try {
      const announcement = alreadyReleasedData(alreadyReleased);
      const imported = importRecordData(importOrigin);
      const freeSlug = await slugForNewRelease(urlSlug, artistId, !!imported);
      if (!freeSlug) {
        throw new AppError({
          httpCode: 400,
          description: "Can't create a trackGroup with an existing urlSlug",
        });
      }

      const artist = await prisma.profile.findFirst({
        where: {
          id: Number(artistId),
        },
        include: {
          artistLabels: true,
        },
      });

      if (!artist) {
        return res.status(404).json({
          error: "Artist not found",
        });
      }

      let paymentToUserId: number | undefined = undefined;

      if (
        artist?.artistLabels?.some(
          (label) =>
            label.labelUserId === user.id &&
            label.canLabelAddReleases &&
            label.isArtistApproved &&
            label.isLabelApproved
        )
      ) {
        paymentToUserId = user.id;
      }

      const result = await prisma.trackGroup.create({
        data: {
          title,
          about,
          credits,
          type,
          profile: { connect: { id: artistId } },
          publishedAt: publishedAt ? new Date(publishedAt) : undefined,
          minPrice,
          suggestedPrice,
          paymentToUser: paymentToUserId
            ? { connect: { id: paymentToUserId } }
            : undefined,
          platformPercent: await getPlatformFeeForProfile(artist.id),
          releaseDate: releaseDate ? new Date(releaseDate) : undefined,
          adminEnabled: true,
          urlSlug: freeSlug,
          ...announcement,
          ...(imported ? { importedRelease: { create: imported } } : {}),
        },
        include: { trackGroupArtists: trackGroupArtistsInclude, profile: true },
      });
      return res.json({
        result: processSingleTrackGroup(result, {
          loggedInUserId: user.id,
        }),
      });
    } catch (e) {
      next(e);
    }
  }

  POST.apiDoc = {
    summary: "Creates a trackGroup belonging to a user",
    parameters: [
      {
        in: "path",
        name: "artistId",
        required: true,
        type: "number",
      },
      {
        in: "body",
        name: "trackGroup",
        description:
          "Also accepts alreadyReleased: true for back catalogue, which marks the release as already announced so publishing it never notifies followers, never goes to ActivityPub and never grants it to auto-purchase subscription tiers on its own. Also accepts importOrigin, the identifier of the release in the archive it is imported from. It is recorded so a later import recognises the release, and when urlSlug is already taken a free one is picked instead of failing.",
        schema: {
          $ref: "#/definitions/TrackGroup",
        },
      },
    ],
    responses: {
      200: {
        description: "Created trackgroup",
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

  return operations;
}
