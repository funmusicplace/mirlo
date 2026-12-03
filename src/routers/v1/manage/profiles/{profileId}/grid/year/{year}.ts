import prisma from "@mirlo/prisma";
import { YearGridKind } from "@mirlo/prisma/client";
import { NextFunction, Request, Response } from "express";
import { flatMap, uniq } from "lodash";

import {
  profileOwnedByLoggedInUser,
  userAuthenticated,
} from "../../../../../../../auth/passport";
import { findProfileIdForURLSlug } from "../../../../../../../utils/artist";
import { AppError } from "../../../../../../../utils/error";
import { findSupportedProfiles } from "../../../../../../../utils/supportedProfiles";

export default function () {
  const operations = {
    PUT: [userAuthenticated, profileOwnedByLoggedInUser, PUT],
  };

  async function PUT(req: Request, res: Response, next: NextFunction) {
    try {
      const year = Number(req.params.year);
      if (!Number.isInteger(year)) {
        throw new AppError({
          httpCode: 400,
          description: '"year" must be an integer',
        });
      }
      const { kind, items, headline, published } = req.body as {
        kind: YearGridKind;
        items: number[];
        headline?: string | null;
        published: boolean;
      };
      const profile = await prisma.profile.findUniqueOrThrow({
        where: { id: await findProfileIdForURLSlug(req.params.profileId) },
        select: { id: true, userId: true, isListenerProfile: true },
      });
      if (!profile.isListenerProfile) {
        throw new AppError({
          httpCode: 400,
          description: "Only listener profiles can have a grid",
        });
      }

      const supported = await findSupportedProfiles(profile.userId, year);
      const allowed =
        kind === "ARTISTS"
          ? supported.map((s) => s.profile.id)
          : flatMap(supported, (s) => s.releases.map((r) => r.trackGroup.id));
      const ids = uniq(items);
      const unsupported = ids.filter((id) => !allowed.includes(id));
      if (unsupported.length > 0) {
        throw new AppError({
          httpCode: 400,
          description: `Not supported in ${year}: ${unsupported.join(", ")}`,
        });
      }

      const data = {
        kind,
        items: ids,
        headline: headline?.trim() || null,
        publishedAt: published ? new Date() : null,
      };
      const grid = await prisma.yearGrid.upsert({
        where: { profileId_year: { profileId: profile.id, year } },
        create: { profileId: profile.id, year, ...data },
        update: data,
      });

      res.json({ result: grid });
    } catch (e) {
      next(e);
    }
  }

  PUT.apiDoc = {
    summary:
      "Saves the grid of a listener profile for a year. Items must be profiles (ARTISTS) or releases (RELEASES) the owner supported that year",
    parameters: [
      {
        in: "path",
        name: "profileId",
        required: true,
        type: "string",
      },
      {
        in: "path",
        name: "year",
        required: true,
        type: "string",
      },
      {
        in: "body",
        name: "grid",
        required: true,
        schema: {
          type: "object",
          required: ["kind", "items", "published"],
          properties: {
            kind: { type: "string", enum: Object.values(YearGridKind) },
            items: { type: "array", items: { type: "integer" } },
            headline: { type: ["string", "null"], maxLength: 80 },
            published: { type: "boolean" },
          },
        },
      },
    ],
    responses: {
      200: {
        description: "The saved grid",
        schema: {
          type: "object",
          properties: {
            result: {
              type: "object",
              properties: {
                year: { type: "integer" },
                kind: { type: "string" },
                headline: { type: "string" },
                items: { type: "array", items: { type: "integer" } },
                publishedAt: { type: "string" },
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
