import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";

import { assertLoggedIn } from "../../../../../../../auth/getLoggedInUser";
import {
  assertPublishingAllowed,
  profileOwnedByLoggedInUser,
  PUBLISHING_RIGHTS_PROFILE_SELECT,
  userAuthenticated,
} from "../../../../../../../auth/passport";
import { AppError } from "../../../../../../../utils/error";
import { clearPageCache } from "../../../../../../../utils/pageCache";

export default function () {
  const operations = {
    PUT: [userAuthenticated, profileOwnedByLoggedInUser, PUT],
  };

  async function PUT(req: Request, res: Response, next: NextFunction) {
    const { artistId, postId } = req.params as {
      artistId: string;
      postId: string;
    };
    const { publish } = req.body;
    try {
      if (publish !== undefined && publish !== true) {
        throw new AppError({
          httpCode: 400,
          description: "Send publish: true to publish the post",
        });
      }
      const imported = await prisma.importedPost.findFirst({
        where: {
          postId: Number(postId),
          completedAt: null,
          post: { profileId: Number(artistId), deletedAt: null },
        },
        include: {
          post: {
            select: { profile: { select: PUBLISHING_RIGHTS_PROFILE_SELECT } },
          },
        },
      });
      if (!imported) {
        throw new AppError({
          httpCode: 404,
          description: "Imported post not found",
        });
      }
      if (publish) {
        assertLoggedIn(req);
        await assertPublishingAllowed(req.user, imported.post.profile);
      }
      await prisma.$transaction([
        prisma.importedPost.update({
          where: { postId: imported.postId },
          data: { completedAt: new Date() },
        }),
        ...(publish
          ? [
              prisma.post.update({
                where: { id: imported.postId },
                data: { isDraft: false },
              }),
            ]
          : []),
      ]);
      if (publish) {
        clearPageCache();
      }
      res.json({ result: { completed: true } });
    } catch (e) {
      next(e);
    }
  }

  PUT.apiDoc = {
    summary:
      "Marks an imported post as done, so later imports leave it alone, and publishes it when asked. A post that is already done gives a 404.",
    parameters: [
      { in: "path", name: "artistId", required: true, type: "string" },
      { in: "path", name: "postId", required: true, type: "string" },
      {
        in: "body",
        name: "importedPost",
        schema: {
          type: "object",
          properties: {
            publish: { type: "boolean" },
          },
        },
      },
    ],
    responses: {
      200: { description: "The post is marked as done" },
      default: {
        description: "An error occurred",
        schema: { additionalProperties: true },
      },
    },
  };

  return operations;
}
