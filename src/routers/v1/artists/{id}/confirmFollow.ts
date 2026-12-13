import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";

import {
  confirmProfileIdExists,
  subscribeUserToProfile,
} from "../../../../utils/artist";
import { getClient } from "../../../../utils/getClient";
import { getSiteSettings } from "../../../../utils/settings";

type Params = {
  id: string;
};

export default function () {
  const operations = {
    GET: [confirmProfileIdExists, GET],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    const { id: profileId } = req.params as unknown as Params;

    const { email, token } = req.query as unknown as {
      email?: string;
      token?: string;
    };

    try {
      const { applicationUrl } = await getClient();
      const profile = await prisma.profile.findFirst({
        where: {
          id: Number(profileId),
        },
        include: {
          user: true,
          subscriptionTiers: true,
        },
      });

      const confirmation =
        email && token
          ? await prisma.profileUserSubscriptionConfirmation.findFirst({
              where: {
                profileId: Number(profileId),
                email,
                token,
                tokenExpiration: { gte: new Date() },
              },
            })
          : null;

      if (!confirmation) {
        res.redirect(applicationUrl + `/?message=Something went wrong`);
      }

      if (confirmation) {
        let user = await prisma.user.findFirst({
          where: {
            email: confirmation.email,
          },
        });

        if (!user) {
          user = await prisma.user.create({
            data: {
              email: confirmation.email,
              emailConfirmationToken: null,
              emailConfirmationExpiration: null,
            },
          });
        }

        const settings = await getSiteSettings();
        const instanceProfileId = Number(
          settings.settings?.instanceCustomization?.artistId
        );

        if (
          user &&
          profile &&
          instanceProfileId &&
          profile.id === instanceProfileId &&
          !user.receiveMailingList
        ) {
          user = await prisma.user.update({
            where: { id: user.id },
            data: { receiveMailingList: true },
          });
        }

        if (profile) {
          await subscribeUserToProfile(profile, user, confirmation.message, {
            receiveEmail: true,
          });
          await prisma.profileUserSubscriptionConfirmation.delete({
            where: {
              id: confirmation.id,
            },
          });

          res.redirect(
            applicationUrl +
              `/${profile.urlSlug}/checkout-complete?purchaseType=follow`
          );
        }
      }
    } catch (e) {
      next(e);
    }
  }

  GET.apiDoc = {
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
