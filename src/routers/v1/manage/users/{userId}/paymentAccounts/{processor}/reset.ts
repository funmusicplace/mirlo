import prisma from "@mirlo/prisma";
import { User } from "@mirlo/prisma/client";
import bcrypt from "bcryptjs";
import { NextFunction, Request, Response } from "express";

import { assertLoggedIn } from "../../../../../../../auth/getLoggedInUser";
import { userAuthenticated } from "../../../../../../../auth/passport";
import logger from "../../../../../../../logger";
import { AppError, HttpCode } from "../../../../../../../utils/error";
import {
  findAccountId,
  paymentAccountResetCode,
  processorFromParam,
  setPaymentAccount,
} from "../../../../../../../utils/payments/paymentAccount";

type Params = {
  userId: string;
  processor: string;
};

/**
 * POST /v1/manage/users/{userId}/paymentAccounts/{processor}/reset
 *
 * Clears the user's stored account for the processor so they can re-run its
 * onboarding flow. Needed when the user has deleted/disconnected their Stripe
 * account out-of-band — without this, the stale ID makes every subsequent
 * "Set up bank account" attempt fail because Stripe rejects calls against the
 * missing account. See #2085.
 *
 * Requires:
 *   - logged-in user matches the {userId} in the path
 *   - the user's current password
 *   - a 6-digit verification code that was just emailed to the user via
 *     POST /manage/users/{userId}/paymentAccounts/{processor}/resetCode
 *
 * The code is the 2FA element — it proves the requester still controls the
 * inbox associated with the account, not just the password (which could leak
 * or be reused from another breach).
 */
const codeMatches = (
  user: Pick<User, "userConfirmationCode" | "userConfirmationCodeExpiration">,
  code: string
) =>
  !!user.userConfirmationCode &&
  !!user.userConfirmationCodeExpiration &&
  user.userConfirmationCodeExpiration >= new Date() &&
  user.userConfirmationCode === code;

export default function () {
  const operations = {
    POST: [userAuthenticated, POST],
  };

  async function POST(req: Request, res: Response, next: NextFunction) {
    const log = req.logger ?? logger;
    const { userId, processor: processorParam } =
      req.params as unknown as Params;
    const { password, code } = req.body as {
      password?: string;
      code?: string;
    };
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

      if (!password || typeof password !== "string") {
        throw new AppError({
          httpCode: HttpCode.BAD_REQUEST,
          description: "Password is required to reset a payment account",
        });
      }

      const normalizedCode =
        typeof code === "string" ? code.trim().replace(/\s+/g, "") : "";
      if (!normalizedCode) {
        throw new AppError({
          httpCode: HttpCode.BAD_REQUEST,
          description:
            "Verification code is required. Request one via /resetCode first.",
        });
      }

      const user = await prisma.user.findUnique({
        where: { id: Number(userId) },
        omit: { password: false, userConfirmationCode: false },
      });
      if (!user) {
        throw new AppError({
          httpCode: HttpCode.NOT_FOUND,
          description: "User not found",
        });
      }

      const match = await bcrypt.compare(password, user.password);
      if (!match) {
        throw new AppError({
          httpCode: HttpCode.UNAUTHORIZED,
          description: "Wrong password",
        });
      }

      if (
        !codeMatches(user, paymentAccountResetCode(processor, normalizedCode))
      ) {
        throw new AppError({
          httpCode: HttpCode.UNAUTHORIZED,
          description: "Invalid or expired verification code",
        });
      }

      await prisma.user.update({
        where: { id: user.id },
        data: {
          userConfirmationCode: null,
          userConfirmationCodeExpiration: null,
        },
      });

      const accountId = await findAccountId(user.id, processor);
      if (accountId) {
        log.info(
          `paymentAccounts/reset: clearing ${processor} account for user ${user.id} (was ${accountId})`
        );
        await setPaymentAccount(user.id, processor, null);
      }

      return res.json({ result: { processor, accountId: null } });
    } catch (e) {
      next(e);
    }
  }

  POST.apiDoc = {
    summary:
      "Clears the user's stored account for a payment processor so they can reconnect from scratch",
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
      {
        in: "body",
        name: "credentials",
        required: true,
        schema: {
          type: "object",
          required: ["password", "code"],
          properties: {
            password: { type: "string" },
            code: {
              type: "string",
              description:
                "6-digit verification code emailed via /resetCode endpoint",
            },
          },
        },
      },
    ],
    responses: {
      200: {
        description: "Payment account cleared",
      },
      default: {
        description: "An error occurred",
        schema: { additionalProperties: true },
      },
    },
  };

  return operations;
}
