import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";

import { assertLoggedIn } from "../../../../../auth/getLoggedInUser";
import {
  assertPublishingAllowed,
  PUBLISHING_RIGHTS_PROFILE_SELECT,
  userOrAppAuthenticated,
} from "../../../../../auth/passport";
import logger from "../../../../../logger";
import { sendPostNotificationQueue } from "../../../../../queues/send-post-notification-queue";
import { serializePost } from "../../../../../serializers/post";
import { clearPageCache } from "../../../../../utils/pageCache";
import { doesPostBelongToUser } from "../../../../../utils/post";
import { postImagesForContent } from "../../../../../utils/postContent";

export default function () {
  const operations = {
    PUT: [userOrAppAuthenticated, doesPostBelongToUser, PUT],
  };

  async function PUT(req: Request, res: Response, next: NextFunction) {
    const log = req.logger ?? logger;
    const { postId } = req.params;

    try {
      assertLoggedIn(req);
      const existingPost = await prisma.post.findFirst({
        where: { id: Number(postId) || undefined },
        include: { profile: { select: PUBLISHING_RIGHTS_PROFILE_SELECT } },
      });
      if (existingPost?.isDraft) {
        await assertPublishingAllowed(req.user, existingPost.profile);
      }
      const updatedPost = await prisma.post.update({
        where: { id: Number(postId) || undefined },
        data: { isDraft: !existingPost?.isDraft },
        include: { images: postImagesForContent },
      });

      // If post is being reverted to draft (isDraft transitioning from false to true),
      // remove any pending notification jobs to prevent emails from being sent.
      // This provides a grace period for users to unpublish if needed.
      if (existingPost?.isDraft === false && updatedPost.isDraft === true) {
        log.info(
          `publish: removing pending notification job for post ${postId}`
        );
        // Find all jobs for this post and remove pending ones
        const jobs = await sendPostNotificationQueue.getJobs([
          "delayed",
          "waiting",
          "active",
        ]);
        for (const job of jobs) {
          if (job.data.postId === Number(postId)) {
            await job.remove();
            log.info(
              `publish: removed pending job ${job.id} for post ${postId}`
            );
          }
        }
      }

      clearPageCache();

      res.json({
        result: serializePost(updatedPost, undefined, undefined, true),
      });
    } catch (error) {
      next(error);
    }
  }

  PUT.apiDoc = {
    summary: "Publishes a Post",
    parameters: [
      {
        in: "path",
        name: "postId",
        required: true,
        type: "string",
      },
    ],
    responses: {
      200: {
        description: "Updated post",
        schema: {
          $ref: "#/definitions/Post",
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
