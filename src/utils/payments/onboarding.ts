import { PaymentProcessorName } from "@mirlo/prisma/client";
import { Request } from "express";

import { AppError, HttpCode } from "../error";
import { canUsePayPal } from "../paypal";
import { getSiteSettings } from "../settings";

import { processorFromParam } from "./paymentAccount";
import { getPaymentProcessor } from "./PaymentProcessor";

const { API_DOMAIN } = process.env;

export const assertOwnAccount = (req: Request) => {
  if (!req.user || Number(req.params.userId) !== Number(req.user.id)) {
    throw new AppError({
      httpCode: HttpCode.UNAUTHORIZED,
      description: "Can only manage your own payment account",
    });
  }
  return req.user;
};

export const connectableProcessor = async (
  param: string | undefined,
  user: Express.User
) => {
  const name = processorFromParam(param);
  if (
    !name ||
    (name === PaymentProcessorName.PAYPAL &&
      !canUsePayPal(await getSiteSettings(), user))
  ) {
    throw new AppError({
      httpCode: HttpCode.NOT_FOUND,
      description: "Unknown payment processor",
    });
  }
  return getPaymentProcessor(name);
};

export const onboardingUrl = (
  userId: number,
  name: PaymentProcessorName,
  route: "connect" | "connectComplete"
) =>
  `${API_DOMAIN}/v1/manage/users/${userId}/paymentAccounts/${name.toLowerCase()}/${route}`;
