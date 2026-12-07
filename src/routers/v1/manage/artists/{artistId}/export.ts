import { pipeline } from "stream/promises";

import archiver from "archiver";
import contentDisposition from "content-disposition";
import { NextFunction, Request, Response } from "express";
import filenamify from "filenamify";

import {
  profileBelongsToLoggedInUser,
  userAuthenticated,
} from "../../../../../auth/passport";
import logger from "../../../../../logger";
import {
  buildDirectExportFiles,
  ExportContents,
} from "../../../../../utils/artistExport";
import { AppError } from "../../../../../utils/error";
import { appendEntries } from "../../../../../utils/exportFiles";
import { getInstanceName } from "../../../../../utils/settings";

const EXPORT_PARTS = ["profile", "posts"];

const exportContents = (include: unknown): ExportContents => {
  const parts = (typeof include === "string" ? include.split(",") : [])
    .map((part) => part.trim())
    .filter((part) => part !== "");
  if (
    parts.length === 0 ||
    parts.some((part) => !EXPORT_PARTS.includes(part))
  ) {
    throw new AppError({
      httpCode: 400,
      description: `include must list some of: ${EXPORT_PARTS.join(", ")}`,
    });
  }
  return {
    includeProfile: parts.includes("profile"),
    includePosts: parts.includes("posts"),
  };
};

export default function () {
  const operations = {
    GET: [userAuthenticated, profileBelongsToLoggedInUser, GET],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    const { artistId } = req.params as { artistId: string };

    try {
      const contents = exportContents(req.query.include);
      const { profileName, files } = await buildDirectExportFiles(
        Number(artistId),
        contents
      );
      const filename = `${filenamify(
        `${profileName} - ${await getInstanceName()} export`
      )}.zip`;

      const archive = archiver("zip", { store: true });
      res.setHeader("Content-Type", "application/zip");
      res.setHeader(
        "Content-Disposition",
        contentDisposition(filename, { type: "attachment" })
      );
      const sent = pipeline(archive, res);
      sent.catch(() => archive.abort());
      await appendEntries(archive, files, sent);
      await Promise.race([archive.finalize(), sent]);
      await sent;
    } catch (e) {
      if (res.headersSent) {
        logger.info(`export: download of profile ${artistId} stopped: ${e}`);
        return;
      }
      next(e);
    }
  }

  GET.apiDoc = {
    summary:
      "Downloads the profile information and/or the posts with their images, without the music, as a zip that can be imported into Mirlo or used to start a Faircamp site",
    parameters: [
      { in: "path", name: "artistId", required: true, type: "string" },
      {
        in: "query",
        name: "include",
        required: true,
        type: "string",
        description: "Comma-separated list of: profile, posts",
      },
    ],
    responses: {
      200: { description: "The zip bytes" },
      default: {
        description: "An error occurred",
        schema: { additionalProperties: true },
      },
    },
  };

  return operations;
}
