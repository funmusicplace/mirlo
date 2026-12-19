import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";
import { merge } from "lodash";

import { assertLoggedIn } from "../../../../../auth/getLoggedInUser";
import {
  profileBelongsToLoggedInUser,
  profileOwnedByLoggedInUser,
  userAuthenticated,
  userOrAppAuthenticated,
} from "../../../../../auth/passport";
import { serializeProfile } from "../../../../../serializers/artist";
import { withPrivateProperties } from "../../../../../serializers/utils";
import {
  asSlugConflictError,
  deleteProfile,
  findProfileIdForURLSlug,
  isProfileSlugTaken,
  singleInclude,
} from "../../../../../utils/artist";
import { clearTrackGroupDownloads } from "../../../../../utils/downloadCache";
import { AppError } from "../../../../../utils/error";
import generateSlug from "../../../../../utils/generateSlug";
import { merchImagesInclude } from "../../../../../utils/merch";
import { sanitizeProfileEmailMessages } from "../../../../../utils/postContent";
import { assertProfileUpdateAllowed } from "../../../../../utils/profileCapabilities";
import { canProfileImportSubscribers } from "../../../../../utils/trustLevel";

type Params = {
  artistId: string;
};

export default function () {
  const operations = {
    PUT: [userOrAppAuthenticated, profileBelongsToLoggedInUser, PUT],
    GET: [userAuthenticated, profileBelongsToLoggedInUser, GET],
    DELETE: [userAuthenticated, profileOwnedByLoggedInUser, DELETE],
  };

  async function PUT(req: Request, res: Response, next: NextFunction) {
    const { artistId: profileId } = req.params as unknown as Params;
    const {
      bio,
      name,
      urlSlug,
      properties,
      links,
      linksJson,
      location,
      activityPub,
      federatedStreaming,
      purchaseEntireCatalogMinPrice,
      purchaseEntireCatalogPercentage,
      purchaseEntireCatalogEnabled,
      defaultPlatformFee,
      tourDates,
      shortDescription,
      maxFreePlays,
      announcementText,
      allowDirectMessages,
      notifyOnSubscriptionEnd,
      allowFediverseMentions,
      displayLabelUserId,
      paymentToUserId,
    } = req.body;
    assertLoggedIn(req);
    const user = req.user;

    if (
      purchaseEntireCatalogPercentage !== undefined &&
      purchaseEntireCatalogPercentage !== null &&
      (purchaseEntireCatalogPercentage < 0 ||
        purchaseEntireCatalogPercentage > 100)
    ) {
      return next(
        new AppError({
          httpCode: 400,
          description:
            "purchaseEntireCatalogPercentage must be between 0 and 100",
        })
      );
    }

    try {
      const existingProfile = await prisma.profile.findFirst({
        where: {
          id: Number(profileId),
        },
      });
      // FIXME: check type of properties object.
      const oldProperties = existingProfile?.properties || {};

      const isChangingPaymentTo =
        paymentToUserId !== undefined &&
        (paymentToUserId === null ? null : Number(paymentToUserId)) !==
          existingProfile?.paymentToUserId;
      if (
        isChangingPaymentTo &&
        existingProfile?.userId !== user.id &&
        !user.isAdmin
      ) {
        throw new AppError({
          httpCode: 403,
          description: "Only the owner of this artist can change payouts",
        });
      }
      if (isChangingPaymentTo && req.oauth) {
        throw new AppError({
          httpCode: 403,
          description:
            "Payouts can only be changed while signed in on the site",
        });
      }

      assertProfileUpdateAllowed(existingProfile, req.body);

      if (
        urlSlug &&
        (await isProfileSlugTaken(generateSlug(urlSlug), Number(profileId)))
      ) {
        throw new AppError({
          httpCode: 400,
          description: `"urlSlug" is already in use`,
        });
      }

      let federatedStreamingOptInDate =
        existingProfile?.federatedStreamingOptInDate;
      let federatedStreamingOptOutDate =
        existingProfile?.federatedStreamingOptOutDate;

      if (
        federatedStreaming !== undefined &&
        existingProfile?.federatedStreaming !== federatedStreaming
      ) {
        if (federatedStreaming) {
          federatedStreamingOptInDate = new Date(Date.now());
        } else {
          federatedStreamingOptOutDate = new Date(Date.now());
        }
      }

      let renamedTrackGroupIds: number[] = [];
      const updatedCount = await prisma.$transaction(async (tx) => {
        if (paymentToUserId !== undefined && paymentToUserId !== null) {
          const approvedLabel = await tx.artistLabel.findFirst({
            where: {
              artistId: Number(profileId),
              labelUserId: Number(paymentToUserId),
              isArtistApproved: true,
              isLabelApproved: true,
            },
          });
          if (!approvedLabel) {
            throw new AppError({
              httpCode: 400,
              description:
                "Payments can only be sent to a label you've both approved.",
            });
          }
        }

        if (displayLabelUserId !== undefined) {
          await tx.artistLabel.updateMany({
            where: {
              artistId: Number(profileId),
              isDisplayedOnArtistPage: true,
            },
            data: { isDisplayedOnArtistPage: false },
          });
          if (displayLabelUserId !== null) {
            const approvedLabel = await tx.artistLabel.findFirst({
              where: {
                artistId: Number(profileId),
                labelUserId: Number(displayLabelUserId),
                isArtistApproved: true,
                isLabelApproved: true,
              },
            });
            if (!approvedLabel) {
              throw new AppError({
                httpCode: 400,
                description:
                  "This label is not approved on both sides yet, so it can't be displayed on the artist page.",
              });
            }
            await tx.artistLabel.update({
              where: {
                labelUserId_artistId: {
                  artistId: Number(profileId),
                  labelUserId: Number(displayLabelUserId),
                },
              },
              data: { isDisplayedOnArtistPage: true },
            });
          }
        }

        const result = await tx.profile.updateMany({
          where: {
            id: Number(profileId),
          },
          data: {
            bio,
            name,
            links,
            linksJson,
            location,
            activityPub,
            federatedStreaming,
            federatedStreamingOptInDate,
            federatedStreamingOptOutDate,
            purchaseEntireCatalogMinPrice,
            purchaseEntireCatalogPercentage,
            purchaseEntireCatalogEnabled,
            defaultPlatformFee,
            shortDescription,
            maxFreePlays,
            announcementText,
            allowDirectMessages,
            notifyOnSubscriptionEnd,
            allowFediverseMentions,
            ...(paymentToUserId !== undefined
              ? {
                  paymentToUserId:
                    paymentToUserId === null ? null : Number(paymentToUserId),
                }
              : {}),
            ...(urlSlug
              ? {
                  urlSlug: generateSlug(urlSlug),
                }
              : {}),
            properties: merge(
              oldProperties,
              sanitizeProfileEmailMessages(properties)
            ),
          },
        });

        if (typeof name === "string" && name.trim() !== "") {
          const outdatedCredits = {
            profileId: Number(profileId),
            artistName: { not: name },
          };
          renamedTrackGroupIds = (
            await tx.trackGroupArtist.findMany({
              where: outdatedCredits,
              select: { trackGroupId: true },
            })
          ).map((credit) => credit.trackGroupId);
          await tx.trackGroupArtist.updateMany({
            where: outdatedCredits,
            data: { artistName: name },
          });
          if (name !== existingProfile?.name) {
            renamedTrackGroupIds.push(
              ...(
                await tx.trackGroup.findMany({
                  where: { profileId: Number(profileId) },
                  select: { id: true },
                })
              ).map((trackGroup) => trackGroup.id)
            );
          }
        }

        if (tourDates) {
          await tx.artistTourDate.deleteMany({
            where: {
              artistId: Number(profileId),
            },
          });
          await tx.artistTourDate.createMany({
            data: tourDates.map((tourDate: any) => ({
              artistId: Number(profileId),
              location: tourDate.location,
              date: new Date(tourDate.date),
              ticketsUrl: tourDate.ticketsUrl,
            })),
          });
        }

        return result.count;
      });

      for (const trackGroupId of new Set(renamedTrackGroupIds)) {
        await clearTrackGroupDownloads(trackGroupId);
      }

      if (updatedCount) {
        const artist = await prisma.profile.findFirst({
          where: { id: Number(profileId) },
        });
        res.json({
          result: artist
            ? withPrivateProperties(
                serializeProfile(artist, Number(user.id)),
                artist
              )
            : artist,
        });
      } else {
        res.json({
          error: "An unknown error occurred",
        });
      }
    } catch (error) {
      next(asSlugConflictError(error));
    }
  }

  PUT.apiDoc = {
    summary: "Updates an artist belonging to a user",
    parameters: [
      {
        in: "path",
        name: "artistId",
        required: true,
        type: "string",
      },
      {
        in: "body",
        name: "artist",
        schema: {
          $ref: "#/definitions/Artist",
        },
      },
    ],
    responses: {
      200: {
        description: "Updated artist",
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

  async function GET(req: Request, res: Response, next: NextFunction) {
    const { artistId: profileId } = req.params as unknown as Params;
    assertLoggedIn(req);
    const user = req.user;

    const castProfileId = await findProfileIdForURLSlug(profileId);
    try {
      const artist = await prisma.profile.findFirst({
        where: {
          id: Number(castProfileId),
        },
        include: {
          ...singleInclude({ includePrivate: true, includeHiddenTiers: true }),
          merch: {
            where: {
              deletedAt: null,
            },
            include: {
              images: merchImagesInclude,
              includePurchaseTrackGroup: true,
            },
          },
        } as any,
      });

      if (!artist) {
        return res.status(404).json({
          error: "Artist not found",
        });
      } else {
        return res.json({
          result: {
            ...withPrivateProperties(
              serializeProfile(artist, Number(user.id), true),
              artist
            ),
            canImportSubscribers: await canProfileImportSubscribers(
              artist.id,
              user
            ),
          },
        });
      }
    } catch (e) {
      next(e);
    }
  }

  GET.apiDoc = {
    summary: "Returns artist information that belongs to a user",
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
        description: "An artist that matches the id",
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

  async function DELETE(req: Request, res: Response, next: NextFunction) {
    const { artistId: profileId } = req.params as unknown as Params;
    assertLoggedIn(req);
    try {
      // Admins can delete profiles they don't own, so use the profile's
      // owner rather than the logged-in user
      const profile = await prisma.profile.findFirst({
        where: { id: Number(profileId) },
        select: { userId: true },
      });
      if (!profile) {
        throw new AppError({ httpCode: 404, description: "Artist not found" });
      }
      await deleteProfile(profile.userId, Number(profileId));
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
