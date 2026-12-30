import { PaymentProcessorName } from "@mirlo/prisma/client";
import { Request, Response } from "express";

import { userLoggedInWithoutRedirect } from "../../../../../../../auth/passport";
import logger from "../../../../../../../logger";
import { AppError, HttpCode } from "../../../../../../../utils/error";
import { getClient } from "../../../../../../../utils/getClient";
import { refreshPaymentAccountStatus } from "../../../../../../../utils/paymentAccountStatus";
import {
  assertOwnAccount,
  connectableProcessor,
} from "../../../../../../../utils/payments/onboarding";
import {
  processorFromParam,
  setPaymentAccount,
} from "../../../../../../../utils/payments/paymentAccount";
import { getPaymentProcessor } from "../../../../../../../utils/payments/PaymentProcessor";

const storeReturnedAccount = async (
  req: Request,
  name: PaymentProcessorName
) => {
  const processor = getPaymentProcessor(name);
  if (!processor.completeOnboarding) {
    return;
  }
  const user = assertOwnAccount(req);
  await connectableProcessor(req.params.processor, user);
  const accountId = await processor.completeOnboarding(user.id);
  if (!accountId) {
    throw new AppError({
      httpCode: HttpCode.NOT_FOUND,
      description: `No ${name} account was connected for user ${user.id}`,
    });
  }
  await setPaymentAccount(user.id, name, accountId);
};

export default function () {
  const operations = {
    GET: [userLoggedInWithoutRedirect, GET],
  };

  async function GET(req: Request, res: Response) {
    const name = processorFromParam(req.params.processor);
    let outcome = "done";
    if (name) {
      try {
        await storeReturnedAccount(req, name);
      } catch (e) {
        logger.error(e);
        outcome = "failed";
      }
      await refreshPaymentAccountStatus(Number(req.params.userId), name).catch(
        (e) => logger.error(e)
      );
    }
    try {
      const client = await getClient();
      const query = name ? `?${name.toLowerCase()}Connect=${outcome}` : "";
      res.redirect(`${client?.applicationUrl}/manage${query}`);
    } catch (e) {
      logger.error(e);
      res.json({
        error: `Payment account connection encountered a problem`,
      });
    }
  }

  GET.apiDoc = {
    summary: "Where the payment processor sends the user back after onboarding",
    parameters: [
      { in: "path", name: "userId", required: true, type: "string" },
      { in: "path", name: "processor", required: true, type: "string" },
    ],
    responses: {
      302: { description: "Redirect to the manage page" },
    },
  };

  return operations;
}
