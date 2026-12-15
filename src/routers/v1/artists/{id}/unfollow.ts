import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";

import { userOrAppLoggedInWithoutRedirect } from "../../../../auth/passport";
import { AppError } from "../../../../utils/error";
import { isValidUnfollowToken } from "../../../../utils/unfollowToken";

type Params = {
  id: string;
};

export default function () {
  const operations = {
    POST: [userOrAppLoggedInWithoutRedirect, POST],
  };

  async function POST(req: Request, res: Response, next: NextFunction) {
    const { id: profileId } = req.params as unknown as Params;
    const user = req.user;
    const { email, token, emailsOnly } = req.body ?? {};

    try {
      let userIdToRemove: number | undefined = user?.id;
      if (!userIdToRemove) {
        if (
          typeof email !== "string" ||
          typeof token !== "string" ||
          !isValidUnfollowToken(token, email, Number(profileId))
        ) {
          throw new AppError({
            httpCode: 403,
            description:
              "This unsubscribe link isn't valid. Log in to unfollow instead.",
          });
        }
        const relevantUser = await prisma.user.findFirst({
          where: {
            email: email.toLowerCase().trim(),
          },
          select: {
            id: true,
          },
        });
        userIdToRemove = relevantUser?.id;
      }

      if (userIdToRemove) {
        const profile = await prisma.profile.findFirst({
          where: {
            id: Number(profileId),
          },
          include: {
            subscriptionTiers: true,
          },
        });

        if (profile && emailsOnly === true) {
          await prisma.profileUserSubscription.updateMany({
            where: {
              profileSubscriptionTier: { profileId: profile.id },
              userId: userIdToRemove,
              deletedAt: null,
            },
            data: { receiveEmail: false },
          });

          res.status(200).json({
            message: "success",
          });
        } else if (profile) {
          // Free follows (the default tier) have no payment behind them, so
          // "unfollow" removes them outright. Paid subscriptions keep billing
          // and access untouched — this endpoint only turns off the emails,
          // since that's all a "stop receiving emails" link should do.
          await prisma.profileUserSubscription.deleteMany({
            where: {
              profileSubscriptionTier: {
                profileId: profile.id,
                isDefaultTier: true,
              },
              userId: userIdToRemove,
            },
          });
          await prisma.profileUserSubscription.updateMany({
            where: {
              profileSubscriptionTier: {
                profileId: profile.id,
                isDefaultTier: false,
              },
              userId: userIdToRemove,
            },
            data: { receiveEmail: false },
          });

          res.status(200).json({
            message: "success",
          });
        } else {
          throw new AppError({
            httpCode: 404,
            description: "Artist not found",
          });
        }
      } else {
        throw new AppError({
          httpCode: 404,
          description: "User not found",
        });
      }
    } catch (e) {
      next(e);
    }
  }

  POST.apiDoc = {
    summary:
      "Unfollows a user to an artist, or with emailsOnly only stops the artist's emails",
    parameters: [
      {
        in: "path",
        name: "id",
        required: true,
        type: "number",
      },
      {
        in: "body",
        name: "unfollow",
        schema: {
          type: "object",
          properties: {
            email: { type: "string" },
            token: { type: "string" },
            emailsOnly: { type: "boolean" },
          },
        },
      },
    ],
    responses: {
      200: {
        description: "Removed artistSubscriptionTier",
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
