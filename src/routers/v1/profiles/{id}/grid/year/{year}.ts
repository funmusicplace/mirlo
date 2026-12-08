import prisma from "@mirlo/prisma";
import { YearGridKind } from "@mirlo/prisma/client";
import { NextFunction, Request, Response } from "express";

import { serializeProfile } from "../../../../../../serializers/artist";
import { processSingleTrackGroup } from "../../../../../../serializers/trackGroup";
import {
  findProfileIdForURLSlug,
  whereForVisibleProfile,
} from "../../../../../../utils/artist";
import { AppError } from "../../../../../../utils/error";
import { layoutGrid } from "../../../../../../utils/grid";
import { storedImageFileUrl } from "../../../../../../utils/images";
import {
  findPublishedReleases,
  findVisibleProfiles,
  inOrder,
} from "../../../../../../utils/supportedProfiles";

const findItems = async (kind: YearGridKind, ids: number[]) =>
  kind === "ARTISTS"
    ? inOrder(ids, await findVisibleProfiles(ids)).map((p) =>
        serializeProfile(p)
      )
    : inOrder(ids, await findPublishedReleases(ids)).map((tg) =>
        processSingleTrackGroup(tg)
      );

export default function () {
  const operations = {
    GET,
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    try {
      const profileId = await findProfileIdForURLSlug(req.params.id);
      const grid =
        profileId &&
        (await prisma.yearGrid.findFirst({
          where: {
            year: Number(req.params.year),
            publishedAt: { not: null },
            profile: {
              ...whereForVisibleProfile(),
              id: profileId,
              isListenerProfile: true,
            },
          },
          include: { storyImage: true, ogImage: true },
        }));
      if (!grid) {
        throw new AppError({ httpCode: 404, description: "Grid not found" });
      }

      const items = await findItems(grid.kind, grid.items);

      res.json({
        result: {
          year: grid.year,
          kind: grid.kind,
          headline: grid.headline,
          description: grid.description,
          items,
          rows: layoutGrid(items.length),
          storyImageUrl:
            grid.storyImage &&
            storedImageFileUrl(grid.storyImage, { throughApi: true }),
          ogImageUrl: grid.ogImage && storedImageFileUrl(grid.ogImage),
        },
      });
    } catch (e) {
      next(e);
    }
  }

  GET.apiDoc = {
    summary:
      "Returns the published grid of a listener profile for a year, with the rows to lay its tiles out in",
    parameters: [
      {
        in: "path",
        name: "id",
        required: true,
        type: "string",
      },
      {
        in: "path",
        name: "year",
        required: true,
        type: "integer",
        minimum: 2000,
        maximum: 9999,
      },
    ],
    responses: {
      200: {
        description: "A published grid",
        schema: {
          type: "object",
          properties: {
            result: {
              type: "object",
              properties: {
                year: { type: "integer" },
                kind: { type: "string" },
                headline: { type: ["string", "null"] },
                description: { type: ["string", "null"] },
                items: { type: "array", items: { type: "object" } },
                rows: { type: "array", items: { type: "integer" } },
                storyImageUrl: { type: ["string", "null"] },
                ogImageUrl: { type: ["string", "null"] },
              },
            },
          },
        },
      },
      404: {
        description: "No published grid for that profile and year",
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
