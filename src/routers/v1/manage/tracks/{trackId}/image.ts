import prisma from "@mirlo/prisma";
import busboy from "connect-busboy";
import { NextFunction, Request, Response } from "express";

import {
  trackBelongsToLoggedInUser,
  userOrAppAuthenticated,
} from "../../../../../auth/passport";
import { uploadToImageSlot } from "../../../../../queues/processImages";
import { clearTrackGroupDownloads } from "../../../../../utils/downloadCache";
import { AppError } from "../../../../../utils/error";
import { clearImageSlot } from "../../../../../utils/pendingImage";

const findTrack = async (trackId: string) => {
  const track = await prisma.track.findFirst({
    where: { id: Number(trackId) },
    select: {
      id: true,
      trackGroupId: true,
      trackGroup: { select: { profileId: true } },
    },
  });
  if (!track) {
    throw new AppError({ httpCode: 404, description: "Track not found" });
  }
  return track;
};

export default function () {
  const operations = {
    PUT: [
      userOrAppAuthenticated,
      trackBelongsToLoggedInUser,
      busboy({
        highWaterMark: 2 * 1024 * 1024,
        limits: {
          fileSize: 15 * 1024 * 1024,
        },
      }),
      PUT,
    ],
    DELETE: [userOrAppAuthenticated, trackBelongsToLoggedInUser, DELETE],
  };

  async function PUT(req: Request, res: Response, next: NextFunction) {
    try {
      const track = await findTrack(req.params.trackId);

      const { jobId, imageId } = await uploadToImageSlot(
        { req, res },
        "TRACK",
        track.id,
        track.trackGroup.profileId
      );

      res.json({ result: { jobId, imageId } });
    } catch (error) {
      next(error);
    }
  }

  PUT.apiDoc = {
    summary: "Uploads an image for a track, shown instead of the album cover",
    parameters: [
      {
        in: "path",
        name: "trackId",
        required: true,
        type: "string",
      },
      {
        in: "formData",
        name: "file",
        type: "file",
        required: true,
        description: "The image to upload",
      },
    ],
    responses: {
      200: {
        description: "The queued image job and the new image's id",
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
    try {
      const track = await findTrack(req.params.trackId);

      await clearImageSlot("TRACK", track.id);
      await clearTrackGroupDownloads(track.trackGroupId);

      res.json({ message: "Success" });
    } catch (error) {
      next(error);
    }
  }

  DELETE.apiDoc = {
    summary: "Removes a track's image",
    parameters: [
      {
        in: "path",
        name: "trackId",
        required: true,
        type: "string",
      },
    ],
    responses: {
      200: {
        description: "The image was removed",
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
