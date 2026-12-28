import { PaymentProcessorName } from "@mirlo/prisma/client";
import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";

import { revokeAllConnectedApps } from "../../../../auth/oidc/grants";
import {
  userAuthenticated,
  userHasPermission,
} from "../../../../auth/passport";
import logger from "../../../../logger";
import { serializeUser } from "../../../../serializers/user";
import { AppError } from "../../../../utils/error";
import { refreshPaymentAccountStatus } from "../../../../utils/paymentAccountStatus";
import {
  paymentAccountsSelect,
  setPaymentAccount,
  withStripeAccountId,
} from "../../../../utils/payments/paymentAccount";
import { sendSecurityAlert } from "../../../../utils/securityAlerts";
import { isTrustLevel, setUserTrustLevel } from "../../../../utils/trustLevel";
import { deleteUser } from "../../../../utils/user";

const setStripeAccount = async (
  userId: number,
  stripeAccountId: string | null | undefined
) => {
  if (stripeAccountId === undefined) {
    return;
  }
  await setPaymentAccount(
    userId,
    PaymentProcessorName.STRIPE,
    stripeAccountId?.trim() || null
  );
  try {
    await refreshPaymentAccountStatus(userId, PaymentProcessorName.STRIPE);
  } catch (e) {
    logger.error(
      `admin/users: couldn't check the Stripe account of user ${userId}`,
      e
    );
  }
};

export default function () {
  const operations = {
    PUT: [userAuthenticated, userHasPermission("admin"), PUT],
    GET: [userAuthenticated, userHasPermission("admin"), GET],
    DELETE: [userAuthenticated, userHasPermission("admin"), DELETE],
  };

  async function PUT(req: Request, res: Response, next: NextFunction) {
    const {
      email,
      isLabelAccount,
      isAdmin,
      featureFlags,
      canCreateArtists,
      stripeAccountId,
      accountingEmail,
      disabled,
      trustLevel,
      resetSpamStrikes,
    } = req.body as {
      email: string;
      isLabelAccount: boolean;
      featureFlags: string[];
      isAdmin: boolean;
      canCreateArtists: boolean;
      stripeAccountId?: string | null;
      accountingEmail?: string;
      disabled?: boolean;
      trustLevel?: number;
      resetSpamStrikes?: boolean;
    };
    try {
      if (trustLevel !== undefined && !isTrustLevel(trustLevel)) {
        throw new AppError({
          httpCode: 400,
          description: "Invalid trust level",
        });
      }
      const previous = await prisma.user.findUnique({
        where: { id: Number(req.params.id) },
        select: { isAdmin: true },
      });
      const updated = await prisma.user.update({
        where: { id: Number(req.params.id) },
        select: { email: true, isAdmin: true },
        data: {
          email: email?.trim().toLowerCase(),
          isLabelAccount,
          featureFlags,
          isAdmin,
          canCreateArtists,
          accountingEmail,
          disabledAt:
            disabled === undefined ? undefined : disabled ? new Date() : null,
          spamStrikes: resetSpamStrikes ? 0 : undefined,
          ...(email !== undefined && {
            emailBouncedAt: null,
            emailBounceReason: null,
          }),
        },
      });
      await setStripeAccount(Number(req.params.id), stripeAccountId);
      if (disabled) {
        await revokeAllConnectedApps(Number(req.params.id));
      }
      if (previous && previous.isAdmin !== updated.isAdmin) {
        await sendSecurityAlert(
          req,
          updated.isAdmin ? "adminGranted" : "adminRevoked",
          { target: updated.email }
        );
      }
      if (trustLevel !== undefined && req.user) {
        await setUserTrustLevel(Number(req.params.id), trustLevel, "ADMIN", {
          changedByUserId: req.user.id,
        });
      }
      res.json({
        message: "success",
      });
    } catch (e) {
      next(e);
    }
  }

  async function GET(req: Request, res: Response, next: NextFunction) {
    const { id } = req.params;
    try {
      const user = await prisma.user.findUnique({
        where: { id: Number(id) },
        select: {
          email: true,
          name: true,
          createdAt: true,
          updatedAt: true,
          lastSeenAt: true,
          id: true,
          canCreateArtists: true,
          profiles: true,
          isLabelAccount: true,
          isAdmin: true,
          featureFlags: true,
          ...paymentAccountsSelect,
          trustLevelChanges: {
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              fromLevel: true,
              toLevel: true,
              reason: true,
              createdAt: true,
              changedBy: { select: { email: true } },
            },
          },
          emailConfirmationToken: true,
          disabledAt: true,
          emailBouncedAt: true,
          emailBounceReason: true,
          trustLevel: true,
          spamStrikes: true,
          currency: true,
          receiveMailingList: true,
          accountingEmail: true,
        },
      });
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }
      const { emailConfirmationToken, ...userWithoutToken } = user;
      res.json({
        result: {
          ...serializeUser(withStripeAccountId(userWithoutToken)),
          hasPendingEmailConfirmation: !!emailConfirmationToken,
        },
      });
    } catch (e) {
      next(e);
    }
  }

  async function DELETE(req: Request, res: Response, next: NextFunction) {
    const { id } = req.params;
    try {
      await deleteUser(Number(id));
      res.json({ message: "Success" });
    } catch (e) {
      next(e);
    }
  }

  DELETE.apiDoc = {
    summary: "Deletes a user",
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
