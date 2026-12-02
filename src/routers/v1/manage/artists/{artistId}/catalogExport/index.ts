import { NextFunction, Request, Response } from "express";

import {
  profileBelongsToLoggedInUser,
  userAuthenticated,
} from "../../../../../../auth/passport";
import {
  assertCatalogExportFormat,
  LOSSLESS_DOWNLOAD_FORMATS,
} from "../../../../../../utils/audioFormats";
import {
  getCatalogExport,
  prepareCatalogExport,
} from "../../../../../../utils/catalogExport";

export default function () {
  const operations = {
    GET: [userAuthenticated, profileBelongsToLoggedInUser, GET],
    POST: [userAuthenticated, profileBelongsToLoggedInUser, POST],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    const { artistId } = req.params as { artistId: string };

    try {
      const format = assertCatalogExportFormat(req.query.format);
      const catalogExport = await getCatalogExport(Number(artistId), format);
      res.json({ result: catalogExport });
    } catch (e) {
      next(e);
    }
  }

  GET.apiDoc = {
    summary:
      "Returns the profile's export of all its releases in a lossless format, with the state of each release",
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
      200: { description: "The export, or null when none was prepared yet" },
      default: {
        description: "An error occurred",
        schema: { additionalProperties: true },
      },
    },
  };

  async function POST(req: Request, res: Response, next: NextFunction) {
    const { artistId } = req.params as { artistId: string };

    try {
      const format = assertCatalogExportFormat(req.body?.format);
      await prepareCatalogExport({
        profileId: Number(artistId),
        format,
        userId: (req.user as Express.User).id,
      });
      res.json({ result: await getCatalogExport(Number(artistId), format) });
    } catch (e) {
      next(e);
    }
  }

  POST.apiDoc = {
    summary:
      "Prepares one zip per release of the profile in a lossless format; releases already prepared are kept",
    parameters: [
      { in: "path", name: "artistId", required: true, type: "string" },
      {
        in: "body",
        name: "body",
        required: true,
        schema: {
          type: "object",
          required: ["format"],
          properties: {
            format: { type: "string", enum: LOSSLESS_DOWNLOAD_FORMATS },
          },
        },
      },
    ],
    responses: {
      200: { description: "The export with the state of each release" },
      default: {
        description: "An error occurred",
        schema: { additionalProperties: true },
      },
    },
  };

  return operations;
}
