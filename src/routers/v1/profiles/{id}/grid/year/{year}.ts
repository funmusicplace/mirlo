import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";
import { compact } from "lodash";

import { serializeProfile } from "../../../../../../serializers/artist";
import { processSingleTrackGroup } from "../../../../../../serializers/trackGroup";
import {
  findProfileIdForURLSlug,
  whereForVisibleProfile,
} from "../../../../../../utils/artist";
import { AppError } from "../../../../../../utils/error";
import { layoutGrid } from "../../../../../../utils/grid";
import { trackGroupArtistsInclude } from "../../../../../../utils/releaseArtists";
import { whereForPublishedTrackGroups } from "../../../../../../utils/trackGroup";

const findItems = async (kind: "ARTISTS" | "RELEASES", ids: number[]) => {
  if (kind === "ARTISTS") {
    const profiles = await prisma.profile.findMany({
      where: {
        ...whereForVisibleProfile(),
        id: { in: ids },
        isListenerProfile: false,
      },
      include: { avatar: true },
    });
    return compact(ids.map((id) => profiles.find((p) => p.id === id))).map(
      (p) => serializeProfile(p)
    );
  }
  const trackGroups = await prisma.trackGroup.findMany({
    where: { ...whereForPublishedTrackGroups(), id: { in: ids } },
    include: {
      trackGroupArtists: trackGroupArtistsInclude,
      profile: true,
      cover: true,
    },
  });
  return compact(ids.map((id) => trackGroups.find((tg) => tg.id === id))).map(
    (tg) => processSingleTrackGroup(tg)
  );
};

export default function () {
  const operations = {
    GET,
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    try {
      const year = Number(req.params.year);
      const profileId = await findProfileIdForURLSlug(req.params.id);
      const grid =
        profileId && Number.isInteger(year)
          ? await prisma.yearGrid.findFirst({
              where: {
                year,
                publishedAt: { not: null },
                profile: {
                  ...whereForVisibleProfile(),
                  id: profileId,
                  isListenerProfile: true,
                },
              },
            })
          : null;
      if (!grid) {
        throw new AppError({ httpCode: 404, description: "Grid not found" });
      }

      const items = await findItems(grid.kind, grid.items);

      res.json({
        result: {
          year: grid.year,
          kind: grid.kind,
          headline: grid.headline,
          items,
          rows: layoutGrid(items.length),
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
        type: "string",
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
                items: { type: "array", items: { type: "object" } },
                rows: { type: "array", items: { type: "integer" } },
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
