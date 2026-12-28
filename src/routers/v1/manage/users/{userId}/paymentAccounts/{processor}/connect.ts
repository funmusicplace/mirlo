import prisma from "@mirlo/prisma";
import { PaymentProcessorName } from "@mirlo/prisma/client";
import { Request, Response, NextFunction } from "express";

import { assertLoggedIn } from "../../../../../../../auth/getLoggedInUser";
import { siteUserAuthenticated } from "../../../../../../../auth/passport";
import logger from "../../../../../../../logger";
import { AppError, HttpCode } from "../../../../../../../utils/error";
import {
  accountIdOf,
  paymentAccountsSelect,
  processorFromParam,
  setPaymentAccount,
} from "../../../../../../../utils/payments/paymentAccount";
import stripe, { isMissingAccount } from "../../../../../../../utils/stripe";
const { API_DOMAIN } = process.env;

type Params = {
  userId: string;
  processor: string;
};

const assertAccountReachable = async (accountId: string) => {
  try {
    await stripe.accounts.retrieve(accountId);
  } catch (e) {
    if (isMissingAccount(e)) {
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
    const { userId, processor } = req.params as unknown as Params;
    assertLoggedIn(req);
    const loggedInUser = req.user;

    try {
      if (Number(userId) !== Number(loggedInUser.id)) {
        throw new AppError({
          httpCode: HttpCode.UNAUTHORIZED,
          description: "Can only connect your own payment account",
        });
      }

      if (processorFromParam(processor) !== PaymentProcessorName.STRIPE) {
        throw new AppError({
          httpCode: HttpCode.NOT_FOUND,
          description: "This payment processor can't be connected here",
        });
      }

      const user = await prisma.user.findUnique({
        where: { id: Number(userId) },
        include: paymentAccountsSelect,
      });
      if (!user) {
        throw new AppError({
          httpCode: HttpCode.NOT_FOUND,
          description: "User not found",
        });
      }

      let accountId = accountIdOf(user, PaymentProcessorName.STRIPE);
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
        refresh_url: `${API_DOMAIN}/v1/manage/users/${userId}/paymentAccounts/stripe/connect`,
        return_url: `${API_DOMAIN}/v1/manage/users/${userId}/paymentAccounts/stripe/connectComplete`,
        type: "account_onboarding", // FIXME: is it ever possible to pass "account_update" here?
      });

      log.info(`Generated Stripe account link`);

      res.redirect(accountLink.url);
    } catch (e) {
      next(e);
    }
  }

  return operations;
}
