import prisma from "@mirlo/prisma";
import { Request, Response, NextFunction } from "express";

import { siteUserAuthenticated } from "../../../../../../../auth/passport";
import { refreshPaymentAccountStatus } from "../../../../../../../utils/paymentAccountStatus";
import {
  assertOwnAccount,
  connectableProcessor,
} from "../../../../../../../utils/payments/onboarding";

export default function () {
  const operations = {
    GET: [siteUserAuthenticated, GET],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    try {
      const user = assertOwnAccount(req);
      const processor = await connectableProcessor(req.params.processor, user);
      const account = await prisma.paymentAccount.findUnique({
        where: {
          userId_processor: { userId: user.id, processor: processor.name },
        },
        select: { accountId: true },
      });
      if (!account) {
        return res.json({ result: null });
      }
      const status = await refreshPaymentAccountStatus(user.id, processor.name);
      return res.json({
        result: status ?? {
          accountId: account.accountId,
          canReceivePayments: false,
          problems: ["accountNotFound"],
        },
      });
    } catch (e) {
      next(e);
    }
  }

  GET.apiDoc = {
    summary:
      "Checks the logged-in user's account with a payment processor and returns its status",
    parameters: [
      { in: "path", name: "userId", required: true, type: "string" },
      {
        in: "path",
        name: "processor",
        required: true,
        type: "string",
        description: "Payment processor, e.g. stripe or paypal",
      },
    ],
    responses: {
      200: {
        description:
          "The account's status, or null when the user hasn't connected one",
        schema: {
          type: "object",
          properties: {
            result: {
              type: "object",
              "x-nullable": true,
              properties: {
                accountId: { type: "string" },
                canReceivePayments: { type: "boolean" },
                email: { type: "string", "x-nullable": true },
                currency: { type: "string", "x-nullable": true },
                scopes: { type: "array", items: { type: "string" } },
                problems: { type: "array", items: { type: "string" } },
              },
            },
          },
        },
      },
      default: {
        description: "An error occurred",
        schema: { additionalProperties: true },
      },
    },
  };

  return operations;
}
