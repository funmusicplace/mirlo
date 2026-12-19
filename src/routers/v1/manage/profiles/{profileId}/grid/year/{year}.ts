import prisma from "@mirlo/prisma";
import { YearGridKind } from "@mirlo/prisma/client";
import { NextFunction, Request, Response } from "express";
import { compact, difference, uniq } from "lodash";

import {
  profileOwnedByLoggedInUser,
  userAuthenticated,
} from "../../../../../../../auth/passport";
import { yearGridImagesQueue } from "../../../../../../../queues/year-grid-images-queue";
import { findProfileIdForURLSlug } from "../../../../../../../utils/artist";
import { AppError } from "../../../../../../../utils/error";
import { MAX_GRID_ITEMS } from "../../../../../../../utils/grid";
import { deleteStoredImages } from "../../../../../../../utils/images";
import { profileTypeHasCapability } from "../../../../../../../utils/profileCapabilities";
import { findSupportedItemIds } from "../../../../../../../utils/supportedProfiles";

const pathParameters = [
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
    type: "integer",
    minimum: 2000,
    maximum: 9999,
  },
];

const gridSchema = {
  type: "object",
  properties: {
    year: { type: "integer" },
    kind: { type: "string" },
    headline: { type: "string" },
    description: { type: "string" },
    items: { type: "array", items: { type: "integer" } },
    publishedAt: { type: "string" },
  },
};

const assertSavable = (year: number, items: number[], published: boolean) => {
  if (year > new Date().getUTCFullYear()) {
    throw new AppError({
      httpCode: 400,
      description: "Can't save a grid for a future year",
    });
  }
  if (published && items.length === 0) {
    throw new AppError({
      httpCode: 400,
      description: "A published grid needs at least one item",
    });
  }
};

export default function () {
  const operations = {
    GET: [userAuthenticated, profileOwnedByLoggedInUser, GET],
    PUT: [userAuthenticated, profileOwnedByLoggedInUser, PUT],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    try {
      const grid = await prisma.yearGrid.findFirst({
        where: {
          year: Number(req.params.year),
          profileId: await findProfileIdForURLSlug(req.params.profileId),
        },
      });
      res.json({ result: grid });
    } catch (e) {
      next(e);
    }
  }

  GET.apiDoc = {
    summary:
      "Returns the saved grid of a listener profile for a year, published or not. Null when none is saved",
    parameters: pathParameters,
    responses: {
      200: {
        description: "The saved grid, or null",
        schema: {
          type: "object",
          properties: { result: { ...gridSchema, type: ["object", "null"] } },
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

  async function PUT(req: Request, res: Response, next: NextFunction) {
    try {
      const year = Number(req.params.year);
      const { kind, items, headline, description, published } = req.body as {
        kind: YearGridKind;
        items: number[];
        headline?: string | null;
        description?: string | null;
        published: boolean;
      };
      assertSavable(year, items, published);
      const profile = await prisma.profile.findUniqueOrThrow({
        where: { id: await findProfileIdForURLSlug(req.params.profileId) },
        select: { id: true, userId: true, type: true },
      });
      if (!profileTypeHasCapability(profile.type, "yearGrid")) {
        throw new AppError({
          httpCode: 400,
          description: "This profile can't have yearGrid",
        });
      }

      const ids = uniq(items);
      const unsupported = difference(
        ids,
        await findSupportedItemIds(profile.userId, year, kind)
      );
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
        description: description?.trim() || null,
        publishedAt: published ? new Date() : null,
      };
      if (!published) {
        const existing = await prisma.yearGrid.findUnique({
          where: { profileId_year: { profileId: profile.id, year } },
          include: { storyImage: true, ogImage: true },
        });
        await deleteStoredImages(
          compact([existing?.storyImage, existing?.ogImage])
        );
      }
      const grid = await prisma.yearGrid.upsert({
        where: { profileId_year: { profileId: profile.id, year } },
        create: { profileId: profile.id, year, ...data },
        update: data,
      });
      const job = published
        ? await yearGridImagesQueue.add("generate-year-grid-images", {
            yearGridId: grid.id,
          })
        : undefined;

      res.json({ result: { ...grid, imageJobId: job?.id ?? null } });
    } catch (e) {
      next(e);
    }
  }

  PUT.apiDoc = {
    summary:
      "Saves the grid of a listener profile for a year. Items must be profiles (ARTISTS) or releases (RELEASES) the owner supported that year",
    parameters: [
      ...pathParameters,
      {
        in: "body",
        name: "grid",
        required: true,
        schema: {
          type: "object",
          required: ["kind", "items", "published"],
          properties: {
            kind: { type: "string", enum: Object.values(YearGridKind) },
            items: {
              type: "array",
              items: { type: "integer" },
              maxItems: MAX_GRID_ITEMS,
            },
            headline: { type: ["string", "null"], maxLength: 80 },
            description: { type: ["string", "null"], maxLength: 150 },
            published: { type: "boolean" },
          },
        },
      },
    ],
    responses: {
      200: {
        description:
          "The saved grid, with the id of the job rendering its images when published",
        schema: {
          type: "object",
          properties: {
            result: {
              ...gridSchema,
              properties: {
                ...gridSchema.properties,
                imageJobId: { type: ["string", "null"] },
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
