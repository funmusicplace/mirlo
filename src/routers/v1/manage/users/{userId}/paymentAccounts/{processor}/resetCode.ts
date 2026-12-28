import { randomInt } from "crypto";

import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";

import { assertLoggedIn } from "../../../../../../../auth/getLoggedInUser";
import { userAuthenticated } from "../../../../../../../auth/passport";
import logger from "../../../../../../../logger";
import { sendMailQueue } from "../../../../../../../queues/send-mail-queue";
import { AppError, HttpCode } from "../../../../../../../utils/error";
import {
  paymentAccountResetCode,
  processorDisplayNames,
  processorFromParam,
} from "../../../../../../../utils/payments/paymentAccount";

type Params = {
  userId: string;
  processor: string;
};

const CODE_EXPIRATION_MS = 15 * 60 * 1000; // 15 minutes

const generateCode = () => randomInt(0, 1_000_000).toString().padStart(6, "0");

/**
 * POST /v1/manage/users/{userId}/paymentAccounts/{processor}/resetCode
 *
 * Sends a 6-digit verification code to the user's email so they can prove
 * they control the inbox before clearing a payment account. The receiving
 * endpoint POST /manage/users/{userId}/paymentAccounts/{processor}/reset requires this code along with
 * the user's password. See #2085 (PR feedback).
 */
export default function () {
  const operations = {
    POST: [userAuthenticated, POST],
  };

  async function POST(req: Request, res: Response, next: NextFunction) {
    const log = req.logger ?? logger;
    const { userId, processor: processorParam } =
      req.params as unknown as Params;
    assertLoggedIn(req);
    const loggedInUser = req.user;

    try {
      if (Number(userId) !== Number(loggedInUser.id)) {
        throw new AppError({
          httpCode: HttpCode.UNAUTHORIZED,
          description: "Can only reset your own payment account",
        });
      }

      const processor = processorFromParam(processorParam);
      if (!processor) {
        throw new AppError({
          httpCode: HttpCode.NOT_FOUND,
          description: "Unknown payment processor",
        });
      }

      const user = await prisma.user.findUnique({
        where: { id: Number(userId) },
      });
      if (!user) {
        throw new AppError({
          httpCode: HttpCode.NOT_FOUND,
          description: "User not found",
        });
      }

      const code = generateCode();
      const expiration = new Date(Date.now() + CODE_EXPIRATION_MS);

      await prisma.user.update({
        where: { id: user.id },
        data: {
          userConfirmationCode: paymentAccountResetCode(processor, code),
          userConfirmationCodeExpiration: expiration,
        },
      });

      log.info(
        `paymentAccounts/resetCode: emailing ${processor} reset code to user ${user.id}`
      );

      await sendMailQueue.add("send-mail", {
        template: "payment-account-reset-code",
        message: { to: user.email },
        locals: { code, processorName: processorDisplayNames[processor] },
      });

      return res.json({ result: { sent: true } });
    } catch (e) {
      next(e);
    }
  }

  POST.apiDoc = {
    summary: "Emails a 2FA code to start a payment account reset",
    parameters: [
      {
        in: "path",
        name: "userId",
        required: true,
        type: "string",
      },
      {
        in: "path",
        name: "processor",
        required: true,
        type: "string",
        description: "Payment processor, e.g. stripe",
      },
    ],
    responses: {
      200: { description: "Verification code emailed" },
      default: {
        description: "An error occurred",
        schema: { additionalProperties: true },
      },
    },
  };

  return operations;
}
