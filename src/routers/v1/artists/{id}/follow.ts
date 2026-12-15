import prisma from "@mirlo/prisma";
import { User } from "@mirlo/prisma/client";
import { NextFunction, Request, Response } from "express";

import { assertLoggedIn } from "../../../../auth/getLoggedInUser";
import {
  userAuthenticated,
  userOrAppLoggedInWithoutRedirect,
} from "../../../../auth/passport";
import {
  confirmProfileIdExists,
  createSubscriptionConfirmation,
  subscribeUserToProfile,
} from "../../../../utils/artist";
import { requireSpamChallenge } from "../../../../utils/cloudflare";
import { AppError } from "../../../../utils/error";
import { getSiteSettings } from "../../../../utils/settings";

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Params = {
  id: string;
};

export default function () {
  const operations = {
    POST: [
      confirmProfileIdExists,
      userOrAppLoggedInWithoutRedirect,
      requireSpamChallenge({
        skip: (req) => Boolean(req.user),
        skipIfNoSecret: true,
      }),
      POST,
    ],
    PUT: [confirmProfileIdExists, userAuthenticated, PUT],
  };

  async function PUT(req: Request, res: Response, next: NextFunction) {
    const { id: profileId } = req.params as unknown as Params;
    const { receiveEmail } = req.body ?? {};

    try {
      assertLoggedIn(req);
      if (typeof receiveEmail !== "boolean") {
        throw new AppError({
          httpCode: 400,
          description: "receiveEmail must be true or false",
        });
      }

      const where = {
        userId: req.user.id,
        deletedAt: null,
        profileSubscriptionTier: { profileId: Number(profileId) },
      };
      const { count } = await prisma.profileUserSubscription.updateMany({
        where,
        data: { receiveEmail },
      });
      if (count === 0) {
        throw new AppError({
          httpCode: 404,
          description: "You don't follow this artist",
        });
      }

      const results = await prisma.profileUserSubscription.findMany({ where });
      res.status(200).json({ results });
    } catch (e) {
      next(e);
    }
  }

  PUT.apiDoc = {
    summary:
      "Turns emails from an artist on or off for the logged-in user, without changing whether they follow or subscribe",
    parameters: [
      {
        in: "path",
        name: "id",
        required: true,
        type: "number",
      },
      {
        in: "body",
        name: "follow",
        schema: {
          type: "object",
          required: ["receiveEmail"],
          properties: {
            receiveEmail: { type: "boolean" },
          },
        },
      },
    ],
    responses: {
      200: {
        description: "The user's subscriptions to the artist",
      },
      default: {
        description: "An error occurred",
        schema: {
          additionalProperties: true,
        },
      },
    },
  };

  async function POST(req: Request, res: Response, next: NextFunction) {
    const { id: profileId } = req.params as unknown as Params;
    const loggedInuser = req.user;

    const { email, message } = req.body ?? {};
    const normalisedEmail =
      typeof email === "string" ? email.trim().toLowerCase() : undefined;

    try {
      const isLoggedIn = Boolean(loggedInuser?.id);

      if (!isLoggedIn && !normalisedEmail) {
        throw new AppError({
          httpCode: 400,
          description: "Email is required",
        });
      }

      if (normalisedEmail && !emailRegex.test(normalisedEmail)) {
        throw new AppError({
          httpCode: 400,
          description: "Email must be valid",
        });
      }

      const profile = await prisma.profile.findFirst({
        where: {
          id: Number(profileId),
        },
        include: {
          user: true,
          subscriptionTiers: true,
        },
      });

      if (!profile) {
        throw new AppError({
          httpCode: 404,
          description: "Artist not found",
        });
      }

      const settings = await getSiteSettings();
      const instanceProfileId = Number(
        settings.settings?.instanceCustomization?.artistId
      );
      const isInstanceProfile =
        instanceProfileId !== undefined && instanceProfileId !== null
          ? profile.id === instanceProfileId
          : false;

      const userSelect = {
        id: true,
        currency: true,
        email: true,
        receiveMailingList: true,
        emailConfirmationToken: true,
      } as const;

      let user: Pick<
        User,
        | "id"
        | "currency"
        | "email"
        | "receiveMailingList"
        | "emailConfirmationToken"
      > | null = null;

      if (isLoggedIn && loggedInuser?.id) {
        user = await prisma.user.findFirst({
          where: { id: loggedInuser.id },
          select: userSelect,
        });

        if (!user) {
          throw new AppError({
            httpCode: 401,
            description: "User not found",
          });
        }

        if (user.emailConfirmationToken) {
          throw new AppError({
            httpCode: 401,
            description: "Please verify your email before subscribing.",
          });
        }

        if (isInstanceProfile && !user.receiveMailingList) {
          user = await prisma.user.update({
            where: { id: user.id },
            data: { receiveMailingList: true },
            select: userSelect,
          });
        }

        const results = await subscribeUserToProfile(
          profile,
          { id: user.id },
          message,
          { receiveEmail: true }
        );

        res.status(200).json({
          results,
        });
        return;
      }

      if (!normalisedEmail) {
        throw new AppError({
          httpCode: 400,
          description: "Email is required",
        });
      }

      user = await prisma.user.findFirst({
        where: { email: normalisedEmail },
        select: userSelect,
      });

      if (
        user?.email &&
        user.email.toLowerCase() === normalisedEmail &&
        user.emailConfirmationToken
      ) {
        throw new AppError({
          httpCode: 401,
          description: "Please verify your email before subscribing.",
        });
      }

      await createSubscriptionConfirmation(normalisedEmail, profile);
      res.status(200).json({
        message: "Success",
      });
    } catch (e) {
      next(e);
    }
  }

  POST.apiDoc = {
    summary: "Follows a user to an artist",
    parameters: [
      {
        in: "path",
        name: "id",
        required: true,
        type: "number",
      },
    ],
    responses: {
      200: {
        description: "Created artistSubscriptionTier",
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
