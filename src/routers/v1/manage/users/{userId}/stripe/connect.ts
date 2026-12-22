import prisma from "@mirlo/prisma";
import { PaymentProcessorName } from "@mirlo/prisma/client";
import { Request, Response, NextFunction } from "express";
import Stripe from "stripe";

import { assertLoggedIn } from "../../../../../../auth/getLoggedInUser";
import { siteUserAuthenticated } from "../../../../../../auth/passport";
import logger from "../../../../../../logger";
import { AppError, HttpCode } from "../../../../../../utils/error";
import {
  findAccountId,
  setPaymentAccount,
} from "../../../../../../utils/payments/paymentAccount";
import stripe from "../../../../../../utils/stripe";
const { API_DOMAIN } = process.env;

type Params = {
  userId: string;
};

const isInaccessibleAccountError = (e: unknown) =>
  e instanceof Stripe.errors.StripePermissionError ||
  (e instanceof Stripe.errors.StripeError && e.code === "account_invalid");

const assertAccountReachable = async (accountId: string) => {
  try {
    await stripe.accounts.retrieve(accountId);
  } catch (e) {
    if (isInaccessibleAccountError(e)) {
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
};

export default function () {
  const operations = {
    GET: [siteUserAuthenticated, GET],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    const log = req.logger ?? logger;
    const { userId } = req.params as unknown as Params;
    assertLoggedIn(req);
    const loggedInUser = req.user;

    if (Number(userId) !== Number(loggedInUser.id)) {
      res.status(401).json({
        error: "Invalid route",
      });
      return;
    }

    try {
      const user = await prisma.user.findUnique({
        where: { id: Number(userId) },
      });
      if (!user) {
        throw new AppError({
          httpCode: HttpCode.NOT_FOUND,
          description: "User not found",
        });
      }

      let accountId = await findAccountId(user.id, PaymentProcessorName.STRIPE);
      const alreadyExisted = !!accountId;

      log.info(
        `Connecting ${user.id} to Stripe. Have existing account: ${alreadyExisted} ${accountId}`
      );

      if (!accountId) {
        const account = await stripe.accounts.create({
          type: "standard",
          email: user.email,
          business_profile: { name: user.name ?? "" },
        });
        await setPaymentAccount(
          user.id,
          PaymentProcessorName.STRIPE,
          account.id
        );
        accountId = account.id;
        log.info(`Created new stripe account ${account.id}`);
      }

      await assertAccountReachable(accountId);

      const accountLink = await stripe.accountLinks.create({
        account: accountId,
        refresh_url: `${API_DOMAIN}/v1/manage/users/${userId}/stripe/connect`,
        return_url: `${API_DOMAIN}/v1/manage/users/${userId}/stripe/connectComplete`,
        type: "account_onboarding", // FIXME: is it ever possible to pass "account_update" here?
      });

      log.info(`Generated Stripe account link`);

      res.redirect(accountLink.url);
    } catch (e) {
      if (e instanceof AppError) {
        return next(e);
      }
      log.error(e);
      res.json({
        error: `Stripe Connect encountered a problem`,
      });
    }
  }

  return operations;
}
