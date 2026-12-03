import { pipeline } from "stream/promises";

import archiver from "archiver";
import contentDisposition from "content-disposition";
import { NextFunction, Request, Response } from "express";
import filenamify from "filenamify";

import {
  profileBelongsToLoggedInUser,
  userAuthenticated,
} from "../../../../../auth/passport";
import { buildProfileExportFiles } from "../../../../../utils/artistExport";
import { getInstanceName } from "../../../../../utils/settings";

export default function () {
  const operations = {
    GET: [userAuthenticated, profileBelongsToLoggedInUser, GET],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    const { artistId } = req.params as { artistId: string };

    try {
      const { profileName, files } = await buildProfileExportFiles(
        Number(artistId)
      );
      const filename = `${filenamify(
        `${profileName} - ${await getInstanceName()} profile`
      )}.zip`;

      const archive = archiver("zip", { store: true });
      for (const file of files) {
        archive.append(file.data, { name: file.name });
      }
      archive.finalize();

      res.setHeader("Content-Type", "application/zip");
      res.setHeader(
        "Content-Disposition",
        contentDisposition(filename, { type: "attachment" })
      );
      await pipeline(archive, res);
    } catch (e) {
      next(e);
    }
  }

  GET.apiDoc = {
    summary:
      "Downloads the profile's information, without its releases, as a zip that can be imported into Mirlo or used to start a Faircamp site",
    parameters: [
      { in: "path", name: "artistId", required: true, type: "string" },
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
