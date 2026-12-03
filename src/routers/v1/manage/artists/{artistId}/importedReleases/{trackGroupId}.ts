import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";

import {
  profileOwnedByLoggedInUser,
  userAuthenticated,
} from "../../../../../../auth/passport";
import { AppError } from "../../../../../../utils/error";

export default function () {
  const operations = {
    PUT: [userAuthenticated, profileOwnedByLoggedInUser, PUT],
  };

  async function PUT(req: Request, res: Response, next: NextFunction) {
    const { artistId, trackGroupId } = req.params as {
      artistId: string;
      trackGroupId: string;
    };
    try {
      if (req.body.completed !== true) {
        throw new AppError({
          httpCode: 400,
          description: "Send completed: true",
        });
      }
      const { count } = await prisma.importedRelease.updateMany({
        where: {
          trackGroupId: Number(trackGroupId),
          trackGroup: { profileId: Number(artistId) },
        },
        data: { completedAt: new Date() },
      });
      if (count === 0) {
        throw new AppError({
          httpCode: 404,
          description: "Imported release not found",
        });
      }
      res.json({ result: { completed: true } });
    } catch (e) {
      next(e);
    }
  }

  PUT.apiDoc = {
    summary:
      "Marks an imported release as done, so later imports leave it alone",
    parameters: [
      { in: "path", name: "artistId", required: true, type: "string" },
      { in: "path", name: "trackGroupId", required: true, type: "string" },
      {
        in: "body",
        name: "importedRelease",
        schema: {
          type: "object",
          properties: { completed: { type: "boolean" } },
        },
      },
    ],
    responses: {
      200: { description: "The release is marked as done" },
      default: {
        description: "An error occurred",
        schema: { additionalProperties: true },
      },
    },
  };

  return operations;
}
