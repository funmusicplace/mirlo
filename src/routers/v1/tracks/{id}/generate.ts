import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";

import { userLoggedInWithoutRedirect } from "../../../../auth/passport";
import { logger } from "../../../../logger";
import { startGeneratingZip } from "../../../../queues/album-queue";
import { assertSupportedDownloadFormat } from "../../../../utils/audioFormats";
import { getFreshZip, trackZipTarget } from "../../../../utils/downloadCache";
import { AppError } from "../../../../utils/error";
import {
  basicTrackGroupInclude,
  FormatOptions,
} from "../../../../utils/trackGroup";

export default function () {
  const operations = {
    GET: [userLoggedInWithoutRedirect, GET],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    const log = req.logger ?? logger;
    const { id: trackId }: { id?: string } = req.params;
    const { format: requestedFormat = "flac" } = req.query as {
      format?: FormatOptions;
    };

    try {
      const format = assertSupportedDownloadFormat(requestedFormat);

      const track = await prisma.track.findFirst({
        where: {
          id: Number(trackId),
          NOT: {
            audio: null,
          },
        },
        include: {
          audio: { where: { uploadState: "SUCCESS" } },
          trackArtists: true,
          image: true,
          trackGroup: basicTrackGroupInclude,
        },
      });

      if (!track) {
        throw new AppError({
          httpCode: 404,
          description: "No track found",
        });
      }

      log.info(`trackId: ${trackId} Found a track`);

      log.info("checking if track is already zipped");
      if (await getFreshZip(trackZipTarget(track, track.trackGroup), format)) {
        log.info("there is already a zip for this track");
        return res.json({
          message: "The album has already been generated",
          result: true,
        });
      }
      log.info("folder for track doesn't exist yet, start generating it");
      const jobId = await startGeneratingZip({
        target: trackZipTarget(track, track.trackGroup),
        format,
      });
      return res.json({
        message: "We've started generating the folder",
        result: { jobId },
      });
    } catch (e) {
      next(e);
    }
  }

  GET.apiDoc = {
    summary: "Generates a zipped folder of the given format for the track",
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
        description:
          "A jobId if the zip has not already been generated or true if it exists",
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
