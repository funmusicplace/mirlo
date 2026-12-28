import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";

import {
  userAuthenticated,
  userHasPermission,
} from "../../../../../auth/passport";
import { AppError } from "../../../../../utils/error";
import { removeZips } from "../../../../../utils/storage";

export default function () {
  const operations = {
    DELETE: [userAuthenticated, userHasPermission("admin"), DELETE],
  };

  async function DELETE(req: Request, res: Response, next: NextFunction) {
    const id = Number(req.params.id);

    try {
      const trackGroup = await prisma.trackGroup.findFirst({
        where: { id },
        select: { id: true },
      });
      if (!trackGroup) {
        throw new AppError({ httpCode: 404, description: "Release not found" });
      }
      await removeZips("trackGroup", trackGroup.id);
      res.json({ message: "Download cache cleared" });
    } catch (error) {
      next(error);
    }
  }

  DELETE.apiDoc = {
    summary: "Deletes a release's cached download zips",
    parameters: [
      {
        in: "path",
        name: "id",
        required: true,
        type: "string",
      },
    ],
    responses: {
      200: {
        description: "Cached download zips deleted",
      },
      404: {
        description: "Release not found",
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
