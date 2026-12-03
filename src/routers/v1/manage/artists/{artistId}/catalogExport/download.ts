import { pipeline } from "stream/promises";

import contentDisposition from "content-disposition";
import { NextFunction, Request, Response } from "express";
import filenamify from "filenamify";

import {
  profileBelongsToLoggedInUser,
  userAuthenticated,
} from "../../../../../../auth/passport";
import {
  assertCatalogExportFormat,
  LOSSLESS_DOWNLOAD_FORMATS,
} from "../../../../../../utils/audioFormats";
import { getCatalogExportArchive } from "../../../../../../utils/catalogExport";
import { AppError } from "../../../../../../utils/error";
import { getInstanceName } from "../../../../../../utils/settings";
import { presignArchive, streamArchive } from "../../../../../../utils/storage";

export default function () {
  const operations = {
    GET: [userAuthenticated, profileBelongsToLoggedInUser, GET],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    const { artistId } = req.params as { artistId: string };

    try {
      const format = assertCatalogExportFormat(req.query.format);
      const archive = await getCatalogExportArchive(Number(artistId), format);

      if (!archive?.archiveKey || !archive.archiveExpiresAt) {
        throw new AppError({
          httpCode: 404,
          description: "No archive is ready for this export",
        });
      }

      const filename = `${filenamify(
        `${archive.profile.name} - ${await getInstanceName()} export`
      )}.zip`;
      const url = await presignArchive(archive.archiveKey, {
        downloadFilename: filename,
        contentType: "application/zip",
        expiresInSeconds: Math.floor(
          (archive.archiveExpiresAt.getTime() - Date.now()) / 1000
        ),
      });

      if (url) {
        return res.json({ result: { url } });
      }

      const stream = await streamArchive(archive.archiveKey);
      if (!stream) {
        throw new AppError({
          httpCode: 500,
          description: "The export archive is missing from storage",
        });
      }
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Length", String(archive.archiveSize));
      res.setHeader(
        "Content-Disposition",
        contentDisposition(filename, { type: "attachment" })
      );
      await pipeline(stream, res);
    } catch (e) {
      next(e);
    }
  }

  GET.apiDoc = {
    summary:
      "Downloads the archive of all the profile's releases in a lossless format",
    parameters: [
      { in: "path", name: "artistId", required: true, type: "string" },
      {
        in: "query",
        name: "format",
        required: true,
        type: "string",
        enum: LOSSLESS_DOWNLOAD_FORMATS,
      },
    ],
    responses: {
      200: {
        description:
          "A presigned download URL ({ result: { url } }), or the zip bytes when presigning is unavailable",
      },
      default: {
        description: "An error occurred",
        schema: { additionalProperties: true },
      },
    },
  };

  return operations;
}
