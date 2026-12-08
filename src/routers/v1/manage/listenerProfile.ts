import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";

import { assertLoggedIn } from "../../../auth/getLoggedInUser";
import {
  canUserCreateListenerProfiles,
  userAuthenticated,
} from "../../../auth/passport";
import { serializeProfile } from "../../../serializers/artist";
import {
  asSlugConflictError,
  createProfileForUser,
  isProfileSlugTaken,
} from "../../../utils/artist";
import { AppError } from "../../../utils/error";
import generateSlug from "../../../utils/generateSlug";

export default function () {
  const operations = {
    POST: [userAuthenticated, POST],
  };

  async function POST(req: Request, res: Response, next: NextFunction) {
    assertLoggedIn(req);
    const user = req.user;
    try {
      if (!(await canUserCreateListenerProfiles(user))) {
        throw new AppError({
          httpCode: 403,
          description: "You can't create a listener profile",
        });
      }
      const urlSlug = generateSlug(String(req.body.urlSlug ?? "").trim());
      if (!urlSlug) {
        throw new AppError({
          httpCode: 400,
          description: '"urlSlug" is required',
        });
      }
      const existing = await prisma.profile.findFirst({
        where: { userId: user.id, isListenerProfile: true },
        select: { id: true },
      });
      if (existing) {
        throw new AppError({
          httpCode: 400,
          description: "You already have a listener profile",
        });
      }
      if (await isProfileSlugTaken(urlSlug)) {
        throw new AppError({
          httpCode: 400,
          description: `"urlSlug" is already in use`,
        });
      }
      const { name } = await prisma.user.findUniqueOrThrow({
        where: { id: user.id },
        select: { name: true },
      });
      const profile = await createProfileForUser(user, {
        name: name || urlSlug,
        urlSlug,
        isListenerProfile: true,
      });
      res.json({ result: serializeProfile(profile, user.id) });
    } catch (e) {
      next(asSlugConflictError(e));
    }
  }

  POST.apiDoc = {
    summary:
      "Creates the logged-in user's listener profile. Each user can have one",
    parameters: [
      {
        in: "body",
        name: "profile",
        required: true,
        schema: {
          type: "object",
          required: ["urlSlug"],
          properties: {
            urlSlug: { type: "string" },
          },
        },
      },
    ],
    responses: {
      200: {
        description: "Created listener profile",
        schema: {
          $ref: "#/definitions/Artist",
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
