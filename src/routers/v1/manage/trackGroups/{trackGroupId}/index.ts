import prisma from "@mirlo/prisma";
import { User } from "@mirlo/prisma/client";
import { NextFunction, Request, Response } from "express";
import { pick } from "lodash";

import { assertLoggedIn } from "../../../../../auth/getLoggedInUser";
import {
  trackGroupBelongsToLoggedInUser,
  userAuthenticated,
  userOrAppAuthenticated,
} from "../../../../../auth/passport";
import { logger } from "../../../../../logger";
import { processSingleTrackGroup } from "../../../../../serializers/trackGroup";
import { clearTrackGroupDownloads } from "../../../../../utils/downloadCache";
import { AppError } from "../../../../../utils/error";
import { isFundraiserSlugTaken } from "../../../../../utils/fundraiser";
import generateSlug from "../../../../../utils/generateSlug";
import { merchImagesInclude } from "../../../../../utils/merch";
import { clearPageCache } from "../../../../../utils/pageCache";
import { trackGroupArtistsInclude } from "../../../../../utils/releaseArtists";
import {
  deleteTrackGroup,
  finalizeTrackGroupPublication,
  grantReleaseToAutoPurchaseTiers,
  trackGroupSingleInclude,
  assertValidTrackGroupArtists,
  updateTrackGroupArtists,
} from "../../../../../utils/trackGroup";

type Params = {
  trackGroupId: string;
  userId: string;
};

const assertOptionalBooleans = (
  data: Record<string, unknown>,
  keys: string[]
) => {
  for (const key of keys) {
    if (data[key] !== undefined && typeof data[key] !== "boolean") {
      throw new AppError({
        httpCode: 400,
        description: `${key} must be a boolean`,
      });
    }
  }
};

const CLIENT_CLOCK_TOLERANCE_MS = 5 * 60 * 1000;

const shouldSilenceFollowers = (
  notifyFollowers: unknown,
  existing: {
    notifiedFollowersAt: Date | null;
    publishedAt: Date | null;
    isPublic: boolean;
  },
  updated: { publishedAt?: string | Date | null; isPublic?: boolean }
) =>
  notifyFollowers === false &&
  !existing.notifiedFollowersAt &&
  !existing.publishedAt &&
  (updated.isPublic ?? existing.isPublic) &&
  !!updated.publishedAt &&
  new Date(updated.publishedAt).getTime() <=
    Date.now() + CLIENT_CLOCK_TOLERANCE_MS;

const quietPublishedAt = (
  silenceFollowers: boolean,
  publishedAt: string | Date | null | undefined
) =>
  silenceFollowers && publishedAt && new Date(publishedAt) > new Date()
    ? new Date()
    : publishedAt;

const isPublicationToFinalize = (
  existing: { isPublic: boolean },
  updated: { isPublic: boolean; publishedAt: Date | null },
  silenceFollowers: boolean
) =>
  !!updated.publishedAt &&
  updated.publishedAt <= new Date() &&
  (silenceFollowers || (!existing.isPublic && updated.isPublic));

const grantQuietReleaseIfAsked = async (
  silenceFollowers: boolean,
  grantToSubscribers: unknown,
  trackGroupId: number
) => {
  if (silenceFollowers && grantToSubscribers === true) {
    try {
      await grantReleaseToAutoPurchaseTiers(trackGroupId, {
        emailSubscribers: false,
      });
    } catch (e) {
      logger.error(
        `PUT trackGroup: failed to grant trackGroup ${trackGroupId} to auto-purchase tiers: ${e}`
      );
    }
  }
};

const resolveTargetProfileId = async (
  requestedProfileId: unknown,
  currentProfileId: number,
  user: User
): Promise<number> => {
  if (requestedProfileId === undefined || requestedProfileId === null) {
    return currentProfileId;
  }

  const profileId = Number(requestedProfileId);

  if (!Number.isInteger(profileId)) {
    throw new AppError({
      httpCode: 400,
      description: "moveToArtistId has to be the id of one of your artists",
    });
  }

  if (profileId === currentProfileId) {
    return currentProfileId;
  }

  const isManagerOfSource = await prisma.profileManager.findFirst({
    where: { profileId: currentProfileId, userId: user.id },
    select: { profileId: true },
  });
  if (isManagerOfSource && !user.isAdmin) {
    throw new AppError({
      httpCode: 403,
      description: "Only the owner of this artist can move its releases",
    });
  }

  const destination = await prisma.profile.findFirst({
    where: {
      id: profileId,
      deletedAt: null,
      ...(user.isAdmin ? {} : { userId: user.id }),
    },
    select: { id: true },
  });

  if (!destination) {
    throw new AppError({
      httpCode: 400,
      description:
        "You can only move a release to another artist on your own account",
    });
  }

  return destination.id;
};

const findNewSlug = async (
  slug: string,
  counter: number,
  profileId: number
): Promise<string> => {
  const verifySlug = await prisma.trackGroup.findFirst({
    where: {
      urlSlug: `${slug}`,
      profileId: profileId,
    },
  });
  if (verifySlug) {
    return await findNewSlug(`${slug}-${counter + 1}`, counter + 1, profileId);
  } else {
    return slug;
  }
};

export default function () {
  const operations = {
    PUT: [userOrAppAuthenticated, trackGroupBelongsToLoggedInUser, PUT],
    DELETE: [userOrAppAuthenticated, trackGroupBelongsToLoggedInUser, DELETE],
    GET: [userAuthenticated, trackGroupBelongsToLoggedInUser, GET],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    const { trackGroupId } = req.params as unknown as Params;
    assertLoggedIn(req);
    const loggedInUser = req.user;

    try {
      const trackGroup = await prisma.trackGroup.findFirst({
        where: {
          id: Number(trackGroupId),
        },
        include: {
          ...trackGroupSingleInclude({
            loggedInUserId: Number(loggedInUser.id),
            ownerId: Number(loggedInUser.id),
          }),
          merch: {
            where: { deletedAt: null },
            include: {
              images: merchImagesInclude,
            },
          },
          fundraiser: true,
          downloadableContent: {
            include: {
              downloadableContent: true,
            },
          },
        },
      });

      if (!trackGroup) {
        throw new AppError({
          httpCode: 404,
          description: "TrackGroup not found",
        });
      }

      return res.status(200).json({
        result: processSingleTrackGroup(trackGroup, {
          loggedInUserId: loggedInUser.id,
        }),
      });
    } catch (e) {
      next(e);
    }
  }

  async function PUT(req: Request, res: Response, next: NextFunction) {
    const { trackGroupId } = req.params as unknown as Params;
    const data = req.body;

    try {
      assertValidTrackGroupArtists(data.trackGroupArtists);

      assertOptionalBooleans(data, [
        "isPublic",
        "notifyFollowers",
        "grantToSubscribers",
      ]);

      for (const key of [
        "minPrice",
        "suggestedPrice",
        "defaultTrackMinPrice",
      ] as const) {
        const raw = data[key];
        if (raw === undefined || raw === null) continue;
        const value = Number(raw);
        if (!Number.isFinite(value) || value < 0) {
          throw new AppError({
            httpCode: 400,
            description: `${key} must be zero or greater`,
          });
        }
      }

      const newValues = pick(data, [
        "title",
        "releaseDate",
        "type",
        "about",
        "minPrice",
        "suggestedPrice",
        "credits",
        "platformPercent",
        "isGettable",
        "paymentToUserId",
        "publishedAt",
        "defaultAllowMirloPromo",
        "defaultTrackAllowIndividualSale",
        "defaultTrackMinPrice",
        "defaultIsPreview",
        "catalogNumber",
        "upc",
        "coverImageAlt",
        "coverCredit",
        "urlSlug",
        "isPreorder",
        "scheduleEndOnReleaseDate",
        "makeTracksPreviewableOnRelease",
        "isPublic",
      ]);

      if (typeof newValues.upc === "string") {
        newValues.upc = newValues.upc.trim() || null;
      }

      const existingTrackGroup = await prisma.trackGroup.findFirst({
        where: { id: Number(trackGroupId) },
        include: { fundraiser: { select: { id: true, urlSlug: true } } },
      });

      if (!existingTrackGroup) {
        throw new AppError({
          httpCode: 404,
          description: "TrackGroup not found",
        });
      }

      assertLoggedIn(req);
      const targetProfileId = await resolveTargetProfileId(
        data.moveToArtistId,
        existingTrackGroup.profileId,
        req.user
      );

      const movingToNewProfile =
        targetProfileId !== existingTrackGroup.profileId;

      if (newValues.paymentToUserId !== undefined) {
        newValues.paymentToUserId =
          newValues.paymentToUserId === null
            ? null
            : Number(newValues.paymentToUserId);
        if (
          newValues.paymentToUserId !== null &&
          !Number.isInteger(newValues.paymentToUserId)
        ) {
          throw new AppError({
            httpCode: 400,
            description: "paymentToUserId must be a user id",
          });
        }
        if (
          newValues.paymentToUserId !== null &&
          newValues.paymentToUserId !== existingTrackGroup.paymentToUserId
        ) {
          const validPayee = await prisma.profile.findFirst({
            where: {
              id: targetProfileId,
              OR: [
                { userId: newValues.paymentToUserId },
                {
                  artistLabels: {
                    some: {
                      labelUserId: newValues.paymentToUserId,
                      canLabelAddReleases: true,
                      isArtistApproved: true,
                      isLabelApproved: true,
                    },
                  },
                },
              ],
            },
            select: { id: true },
          });
          if (!validPayee) {
            throw new AppError({
              httpCode: 400,
              description:
                "Payments can only be sent to the artist or a label you've both approved.",
            });
          }
        }
      }

      if (newValues.urlSlug) {
        newValues.urlSlug =
          generateSlug(newValues.urlSlug) || newValues.urlSlug;
      }

      const slugToCheck = newValues.urlSlug ?? existingTrackGroup.urlSlug;

      if (
        slugToCheck &&
        (movingToNewProfile || slugToCheck !== existingTrackGroup.urlSlug)
      ) {
        newValues.urlSlug = slugToCheck;
        const slugConflict = await prisma.trackGroup.findFirst({
          where: {
            profileId: targetProfileId,
            urlSlug: slugToCheck,
            id: { not: Number(trackGroupId) },
            deletedAt: null,
          },
        });
        if (slugConflict) {
          if (!movingToNewProfile) {
            throw new AppError({
              httpCode: 400,
              description: "Can't re-use URL for existing album",
            });
          }
          newValues.urlSlug = await findNewSlug(
            slugToCheck,
            0,
            targetProfileId
          );
        }
      }

      if (
        movingToNewProfile &&
        existingTrackGroup.fundraiser?.urlSlug &&
        (await isFundraiserSlugTaken(
          targetProfileId,
          existingTrackGroup.fundraiser.urlSlug,
          existingTrackGroup.fundraiser.id
        ))
      ) {
        throw new AppError({
          httpCode: 400,
          description:
            "The artist you're moving this release to already has a fundraiser with the same URL. Change the fundraiser's URL first.",
        });
      }

      if (
        movingToNewProfile &&
        existingTrackGroup.fundraiserId &&
        (await prisma.fundraiserPledge.count({
          where: {
            fundraiserId: existingTrackGroup.fundraiserId,
            paidAt: null,
            cancelledAt: null,
          },
        })) > 0
      ) {
        throw new AppError({
          httpCode: 409,
          description:
            "This release's fundraiser has open pledges. It can be moved once they're paid or cancelled.",
        });
      }

      const silenceFollowers = shouldSilenceFollowers(
        data.notifyFollowers,
        existingTrackGroup,
        newValues
      );
      newValues.publishedAt = quietPublishedAt(
        silenceFollowers,
        newValues.publishedAt
      );

      await prisma.trackGroup.updateMany({
        where: { id: Number(trackGroupId) },
        data: {
          ...newValues,
          ...(movingToNewProfile ? { profileId: targetProfileId } : {}),
          ...(silenceFollowers ? { notifiedFollowersAt: new Date() } : {}),
        },
      });

      const releaseArtistsChanged = await updateTrackGroupArtists(
        Number(trackGroupId),
        data.trackGroupArtists,
        Number(req.user?.id)
      );

      await grantQuietReleaseIfAsked(
        silenceFollowers,
        data.grantToSubscribers,
        Number(trackGroupId)
      );

      if (movingToNewProfile && existingTrackGroup.fundraiserId) {
        await prisma.fundraiser.update({
          where: { id: existingTrackGroup.fundraiserId },
          data: { profileId: targetProfileId },
        });
      }

      let trackGroup = await prisma.trackGroup.findFirst({
        where: { id: Number(trackGroupId) },
        include: { trackGroupArtists: trackGroupArtistsInclude, profile: true },
      });

      if (
        trackGroup?.publishedAt &&
        isPublicationToFinalize(
          existingTrackGroup,
          trackGroup,
          silenceFollowers
        )
      ) {
        trackGroup = await finalizeTrackGroupPublication(
          trackGroup,
          trackGroup.publishedAt
        );
      }

      if (trackGroup?.title && trackGroup.urlSlug.includes("mi-temp-slug")) {
        let slug = generateSlug(newValues.title);
        if (slug === "") {
          slug = "blank";
        }
        const newSlug = await findNewSlug(slug, 0, trackGroup.profileId);
        await prisma.trackGroup.update({
          where: { id: trackGroup.id },
          data: {
            urlSlug: newSlug,
          },
        });
        trackGroup = await prisma.trackGroup.findFirst({
          where: { id: Number(trackGroupId) },
          include: {
            trackGroupArtists: trackGroupArtistsInclude,
            profile: true,
          },
        });
      }

      if (
        trackGroup &&
        (trackGroup.title !== existingTrackGroup.title ||
          trackGroup.releaseDate?.getTime() !==
            existingTrackGroup.releaseDate?.getTime() ||
          trackGroup.catalogNumber !== existingTrackGroup.catalogNumber ||
          movingToNewProfile ||
          releaseArtistsChanged)
      ) {
        await clearTrackGroupDownloads(trackGroup.id);
      }

      clearPageCache();

      res.json({
        result: trackGroup
          ? processSingleTrackGroup(trackGroup, {
              loggedInUserId: req.user?.id,
            })
          : trackGroup,
      });
    } catch (error) {
      next(error);
    }
  }

  PUT.apiDoc = {
    summary: "Updates a trackGroup belonging to a user",
    parameters: [
      {
        in: "path",
        name: "trackGroupId",
        required: true,
        type: "string",
      },
      {
        in: "body",
        name: "trackGroup",
        description:
          "Also accepts notifyFollowers: false, for back catalogue rather than a new release. It only applies in the request that first publishes a public release with a publishedAt in the past: the release is then marked as already announced, so it never notifies followers, never goes to ActivityPub and is not granted to auto-purchase subscription tiers, unless grantToSubscribers: true is sent along, which grants it to those tiers right away, without emailing their subscribers. Elsewhere it is ignored.",
        schema: {
          $ref: "#/definitions/TrackGroup",
        },
      },
    ],
    responses: {
      200: {
        description: "Updated trackgroup",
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
    const { trackGroupId } = req.params as {
      trackGroupId: string;
    };
    try {
      await deleteTrackGroup(Number(trackGroupId), true);

      return res.json({ message: "Success" });
    } catch (e) {
      next(e);
    }
  }

  DELETE.apiDoc = {
    summary: "Deletes a trackGroup belonging to a user",
    parameters: [
      {
        in: "path",
        name: "trackGroupId",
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
