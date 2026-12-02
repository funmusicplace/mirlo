import prisma from "@mirlo/prisma";
import busboy from "connect-busboy";
import { NextFunction, Request, Response } from "express";

import { assertLoggedIn } from "../../../../../../auth/getLoggedInUser";
import {
  profileBelongsToLoggedInUser,
  userOrAppAuthenticated,
} from "../../../../../../auth/passport";
import { logger } from "../../../../../../logger";
import { uploadAndSendToImageQueue } from "../../../../../../queues/processImages";
import { deleteProfileImage } from "../../../../../../utils/artist";
import { busboyOptions } from "../../../../../../utils/images";

type Params = {
  artistId: string;
  userId: string;
};

export default function () {
  const operations = {
    PUT: [
      userOrAppAuthenticated,
      profileBelongsToLoggedInUser,
      busboy(busboyOptions),
      PUT,
    ],
    DELETE: [userOrAppAuthenticated, profileBelongsToLoggedInUser, DELETE],
  };

  async function PUT(req: Request, res: Response, next: NextFunction) {
    const log = req.logger ?? logger;
    const { artistId: profileId } = req.params as unknown as Params;

    try {
      const { jobId, imageId } = await uploadAndSendToImageQueue(
        { req, res },
        // imageType "image" = the generic type stored at the root of the
        // images bucket; model "image" = no extra work after optimization
        // (other callers pass e.g. "trackGroupCover" to clear its zips).
        "image",
        "image",
        "inFormData",
        async (
          fileInfo: { filename: string },
          details: {
            dimensions: "square" | "background" | "banner";
            imageId?: string;
            relation?: string;
            tierId?: number;
          }
        ) => {
          let image;
          log.info(`Upserting image for new image ${fileInfo.filename}`);
          if (details.imageId) {
            image = await prisma.image.findFirst({
              where: {
                id: details.imageId,
                profileId: Number(profileId),
                splashOf: null,
                avatarOf: null,
                backgroundOf: null,
                coverOf: null,
                imageOfTrack: null,
              },
            });
          }
          if (!image) {
            image = await prisma.image.create({
              data: {
                originalFilename: fileInfo.filename,
                dimensions: details.dimensions,
                profileId: Number(profileId),
              },
            });
          }
          log.info("Done upserting image, id: " + image.id);
          return image;
        }
      );

      res.json({ result: { jobId, imageId } });
    } catch (error) {
      next(error);
    }
  }

  PUT.apiDoc = {
    summary: "Updates an artist avatar belonging to a user",
    parameters: [
      {
        in: "path",
        name: "artistId",
        required: true,
        type: "string",
      },
      {
        in: "formData",
        name: "file",
        type: "file",
        required: true,
        description: "The avatar to upload",
      },
    ],
    responses: {
      200: {
        description: "Updated Artist",
        schema: {
          type: "object",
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
      const profile = await prisma.profile.findFirst({
        where: {
          id: Number(profileId),
        },
      });

      if (!profile) {
        res.status(400).json({
          error: "artist must belong to user",
        });
        return next();
      }

      await deleteProfileImage(profile.id, "avatar");

      res.json({ message: "Success" });
    } catch (error) {
      next(error);
    }
  }

  return operations;
}
