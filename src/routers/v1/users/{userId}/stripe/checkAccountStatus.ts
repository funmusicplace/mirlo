import { PaymentProcessorName } from "@mirlo/prisma/client";
import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";

import { userLoggedInWithoutRedirect } from "../../../../../auth/passport";
import { AppError, HttpCode } from "../../../../../utils/error";
import { recordPaymentAccountStatus } from "../../../../../utils/paymentAccountStatus";
import { findAccountId } from "../../../../../utils/payments/paymentAccount";
import stripe, { isMissingAccount } from "../../../../../utils/stripe";

type Params = {
  userId: string;
};

export default function () {
  const operations = {
    GET: [userLoggedInWithoutRedirect, GET],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    const { userId } = req.params as unknown as Params;
    const loggedInUser = req.user;

    try {
      const user = await prisma.user.findUnique({
        where: { id: Number(userId) },
        select: { id: true },
      });
      if (!user) {
        throw new AppError({
          httpCode: HttpCode.NOT_FOUND,
          description: "User not found",
        });
      }
      const accountId = await findAccountId(
        user.id,
        PaymentProcessorName.STRIPE
      );
      if (!accountId) {
        return res.status(200).json({
          result: {
            chargesEnabled: false,
            ...(loggedInUser ? { detailsSubmitted: false } : {}),
          },
        });
      }
      let account;
      try {
        account = await stripe.accounts.retrieve(accountId);
      } catch (e) {
        if (isMissingAccount(e)) {
          await recordPaymentAccountStatus(
            PaymentProcessorName.STRIPE,
            accountId,
            false
          );
          throw new AppError({
            httpCode: HttpCode.FORBIDDEN,
            description:
              "Unable to access Stripe account. The API key may not have permission to access this account or the account may have been deleted.",
          });
        }
        throw new AppError({
          httpCode: HttpCode.INTERNAL_SERVER_ERROR,
          description:
            "Failed to retrieve Stripe account information. Please try again later.",
        });
      }
      await recordPaymentAccountStatus(
        PaymentProcessorName.STRIPE,
        accountId,
        !!account.charges_enabled
      );
      res.status(200).json({
        result: {
          chargesEnabled: account?.charges_enabled ?? false,
          stripeAccountId: accountId,
          defaultCurrency: account?.default_currency?.toUpperCase(),
          ...(loggedInUser
            ? { detailsSubmitted: account?.details_submitted ?? false }
            : {}),
        },
      });
    } catch (e) {
      next(e);
    }
  }

  return operations;
}
