import { NextFunction, Request, Response } from "express";

import { assertLoggedIn } from "../../../../auth/getLoggedInUser";
import { userAuthenticated } from "../../../../auth/passport";
import { AppError } from "../../../../utils/error";
import { findSupportedProfiles } from "../../../../utils/supportedProfiles";

export default function () {
  const operations = {
    GET: [userAuthenticated, GET],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    assertLoggedIn(req);
    try {
      const userId = Number(req.params.userId);
      if (userId !== req.user.id) {
        throw new AppError({ httpCode: 403, description: "Forbidden" });
      }
      const year =
        req.query.year === undefined ? undefined : Number(req.query.year);
      if (year !== undefined && !Number.isInteger(year)) {
        throw new AppError({
          httpCode: 400,
          description: '"year" must be an integer',
        });
      }

      const results = await findSupportedProfiles(userId, year);

      res.json({ results });
    } catch (e) {
      next(e);
    }
  }

  GET.apiDoc = {
    summary:
      "Returns the profiles the logged-in user supported, with the releases they supported on each. Only for the user themself",
    parameters: [
      {
        in: "path",
        name: "userId",
        required: true,
        type: "string",
      },
      {
        in: "query",
        name: "year",
        required: false,
        type: "string",
        description: "Only count support from this calendar year (UTC)",
      },
    ],
    responses: {
      200: {
        description: "Supported profiles, most recent first",
        schema: {
          type: "object",
          properties: {
            results: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  profile: { $ref: "#/definitions/Artist" },
                  paid: { type: "boolean" },
                  sources: { type: "array", items: { type: "string" } },
                  plays: { type: "integer" },
                  firstAt: { type: "string", format: "date-time" },
                  lastAt: { type: "string", format: "date-time" },
                  releases: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        trackGroup: { $ref: "#/definitions/TrackGroup" },
                        paid: { type: "boolean" },
                        sources: { type: "array", items: { type: "string" } },
                        plays: { type: "integer" },
                        firstAt: { type: "string", format: "date-time" },
                        lastAt: { type: "string", format: "date-time" },
                      },
                    },
                  },
                },
              },
            },
          },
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

  return operations;
}
