import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";
import { pick } from "lodash";

import { assertLoggedIn } from "../../../../../auth/getLoggedInUser";
import {
  merchBelongsToLoggedInUser,
  userAuthenticated,
  userOrAppAuthenticated,
} from "../../../../../auth/passport";
import { serializeMerch } from "../../../../../serializers/merch";
import {
  whereForAllProfilesUserCanAddReleasesFor,
  whereForAllProfilesUserCanEdit,
} from "../../../../../utils/artist";
import { AppError } from "../../../../../utils/error";
import generateSlug from "../../../../../utils/generateSlug";
import { deleteMerch, merchImagesInclude } from "../../../../../utils/merch";

type Params = {
  merchId: string;
};

export default function () {
  const operations = {
    PUT: [userOrAppAuthenticated, merchBelongsToLoggedInUser, PUT],
    DELETE: [userOrAppAuthenticated, merchBelongsToLoggedInUser, DELETE],
    GET: [userAuthenticated, merchBelongsToLoggedInUser, GET],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    const { merchId } = req.params as unknown as Params;

    try {
      const merch = await prisma.merch.findFirst({
        where: {
          id: merchId,
        },
        include: {
          profile: { include: { user: { select: { currency: true } } } },
          shippingDestinations: true,
          images: merchImagesInclude,
          includePurchaseTrackGroup: true,
          itemType: true,
          downloadableContent: {
            include: {
              downloadableContent: true,
            },
          },
          optionTypes: { include: { options: true } },
        },
      });

      if (!merch) {
        throw new AppError({
          httpCode: 404,
          description: "Merch not found",
        });
      }

      return res.status(200).json({
        result: serializeMerch(merch),
      });
    } catch (e) {
      next(e);
    }
  }

  async function PUT(req: Request, res: Response, next: NextFunction) {
    const { merchId } = req.params as unknown as Params;
    const data = req.body;

    try {
      for (const key of ["minPrice", "suggestedPrice"] as const) {
        const raw = data[key];
        if (raw === undefined || raw === null) continue;
        const value = Number(raw);
        if (!Number.isFinite(value) || value < 0) {
          throw new AppError({
            httpCode: 400,
            description: `${key} must be zero or greater`,
          });
        }
      }

      const newValues = pick(data, [
        "title",
        "description",
        "minPrice",
        "suggestedPrice",
        "quantityRemaining",
        "isPublic",
        "includePurchaseTrackGroupId",
        "urlSlug",
        "catalogNumber",
        "platformPercent",
        "externalUrl",
        "itemTypeId",
      ]);
      const merch = await prisma.merch.findFirst({
        where: {
          id: merchId,
        },
      });

      if (newValues.includePurchaseTrackGroupId) {
        // check that the artist who owns this merch also
        // owns this trackgroup, or that the logged-in user
        // is the label owner of the trackgroup
        assertLoggedIn(req);
        const user = req.user;
        const trackGroup = await prisma.trackGroup.findFirst({
          where: {
            id: Number(newValues.includePurchaseTrackGroupId),
            OR: [
              { profileId: merch?.profileId },
              { paymentToUserId: user.id },
              { profile: whereForAllProfilesUserCanEdit(user.id) },
              { profile: whereForAllProfilesUserCanAddReleasesFor(user.id) },
            ],
          },
        });

        if (!trackGroup) {
          throw new AppError({
            httpCode: 400,
            description:
              "The includePurchaseTrackGroupId must belong to the merch's artist",
          });
        }
      }

      await prisma.merch.updateMany({
        where: { id: merchId },
        data: {
          ...newValues,
          urlSlug: !merch?.urlSlug // only update slug if it was not set before
            ? generateSlug(newValues.title, merch?.title)
            : undefined,
        },
      });

      const updatedMerch = await prisma.merch.findFirst({
        where: { id: merchId },
        include: {
          profile: { include: { user: { select: { currency: true } } } },
          includePurchaseTrackGroup: true,
          itemType: true,
        },
      });

      res.json({
        result: updatedMerch ? serializeMerch(updatedMerch) : null,
      });
    } catch (error) {
      next(error);
    }
  }

  PUT.apiDoc = {
    summary: "Updates a merch item belonging to a user",
    parameters: [
      {
        in: "path",
        name: "merchId",
        required: true,
        type: "string",
      },
      {
        in: "body",
        name: "merch",
        schema: {
          $ref: "#/definitions/Merch",
        },
      },
    ],
    responses: {
      200: {
        description: "Updated merch",
        schema: {
          $ref: "#/definitions/Merch",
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

  async function DELETE(req: Request, res: Response, next: NextFunction) {
    const { merchId } = req.params as {
      merchId: string;
    };
    try {
      await deleteMerch(merchId);

      return res.json({ message: "Success" });
    } catch (e) {
      next(e);
    }
  }

  DELETE.apiDoc = {
    summary: "Deletes a merch belonging to a user",
    parameters: [
      {
        in: "path",
        name: "merchId",
        required: true,
        type: "string",
      },
    ],
    responses: {
      200: {
        description: "Delete success",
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
