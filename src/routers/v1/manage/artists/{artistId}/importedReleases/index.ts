import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";

import {
  profileOwnedByLoggedInUser,
  userAuthenticated,
} from "../../../../../../auth/passport";

export default function () {
  const operations = {
    GET: [userAuthenticated, profileOwnedByLoggedInUser, GET],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    const { artistId } = req.params as { artistId: string };
    try {
      const imported = await prisma.importedRelease.findMany({
        where: { trackGroup: { profileId: Number(artistId) } },
        select: {
          trackGroupId: true,
          origin: true,
          completedAt: true,
          trackGroup: { select: { deletedAt: true } },
        },
      });
      res.json({
        results: imported.map(({ trackGroup, ...release }) => ({
          ...release,
          isDeleted: !!trackGroup.deletedAt,
        })),
      });
    } catch (e) {
      next(e);
    }
  }

  GET.apiDoc = {
    summary:
      "Lists the releases of the profile that came from an import, deleted ones included, with where each came from and whether the import was done with it",
    parameters: [
      { in: "path", name: "artistId", required: true, type: "string" },
    ],
    responses: {
      200: { description: "The imported releases" },
      default: {
        description: "An error occurred",
        schema: { additionalProperties: true },
      },
    },
  };

  return operations;
}
