import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";

import { userLoggedInWithoutRedirect } from "../../../../auth/passport";
import { logger } from "../../../../logger";
import { startGeneratingZip } from "../../../../queues/album-queue";
import { assertSupportedDownloadFormat } from "../../../../utils/audioFormats";
import {
  getFreshZip,
  trackGroupZipTarget,
} from "../../../../utils/downloadCache";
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
    const { id: trackGroupId }: { id?: string } = req.params;
    const { format: requestedFormat = "flac" } = req.query as {
      format?: FormatOptions;
    };

    try {
      const format = assertSupportedDownloadFormat(requestedFormat);

      const trackGroup = await prisma.trackGroup.findFirst({
        where: {
          id: Number(trackGroupId),
        },
        ...basicTrackGroupInclude,
      });

      if (!trackGroup) {
        throw new AppError({
          httpCode: 404,
          description: "No trackGroup found",
        });
      }

      log.info(`trackGroupId: ${trackGroupId} Found a trackgroup`);

      log.info("checking if trackgroup is already zipped");
      if (await getFreshZip(trackGroupZipTarget(trackGroup), format)) {
        log.info("the trackgroup is already zipped");
        return res.json({
          message: "The album has already been generated",
          result: true,
        });
      }
      log.info("trackGroup doesn't exist yet, start generating it");
      const jobId = await startGeneratingZip({
        target: trackGroupZipTarget(trackGroup),
        format,
        requestedByUserId: req.user?.id,
      });
      return res.json({
        message: "We've started generating the album",
        result: { jobId },
      });
    } catch (e) {
      next(e);
    }
  }

  GET.apiDoc = {
    summary: "Generates a zipped trackGroup of the given format",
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
