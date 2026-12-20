import { NextFunction, Request, Response } from "express";

import {
  profileBelongsToLoggedInUser,
  userAuthenticated,
  requireProfileCapability,
} from "../../../../../../auth/passport";
import {
  assertCatalogExportFormat,
  FAIRCAMP_EXPORT_FORMATS,
  LOSSLESS_DOWNLOAD_FORMATS,
} from "../../../../../../utils/audioFormats";
import {
  getCatalogExport,
  prepareCatalogExport,
} from "../../../../../../utils/catalogExport";
import { AppError } from "../../../../../../utils/error";

export default function () {
  const operations = {
    GET: [userAuthenticated, profileBelongsToLoggedInUser, GET],
    POST: [
      userAuthenticated,
      profileBelongsToLoggedInUser,
      requireProfileCapability("catalogExport"),
      POST,
    ],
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
      const asFaircampSite = req.body?.asFaircampSite === true;
      if (asFaircampSite && !FAIRCAMP_EXPORT_FORMATS.includes(format)) {
        throw new AppError({
          httpCode: 400,
          description: `Faircamp can't use ${format} files. Please ask for one of: ${FAIRCAMP_EXPORT_FORMATS.join(", ")}.`,
        });
      }
      await prepareCatalogExport({
        profileId: Number(artistId),
        format,
        userId: (req.user as Express.User).id,
        asFaircampSite,
        linkPaymentsToInstance:
          asFaircampSite && req.body?.linkPaymentsToInstance === true,
        includeProfile: asFaircampSite || req.body?.includeProfile !== false,
        includePosts: req.body?.includePosts !== false,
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
            asFaircampSite: { type: "boolean" },
            linkPaymentsToInstance: { type: "boolean" },
            includeProfile: { type: "boolean" },
            includePosts: { type: "boolean" },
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
