import prisma from "@mirlo/prisma";
import { Request, Response, NextFunction } from "express";

import { siteUserAuthenticated } from "../../../../../../../auth/passport";
import { AppError, HttpCode } from "../../../../../../../utils/error";
import {
  assertOwnAccount,
  connectableProcessor,
  onboardingUrl,
} from "../../../../../../../utils/payments/onboarding";

export default function () {
  const operations = {
    GET: [siteUserAuthenticated, GET],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    try {
      const loggedInUser = assertOwnAccount(req);
      const processor = await connectableProcessor(
        req.params.processor,
        loggedInUser
      );
      const user = await prisma.user.findUnique({
        where: { id: loggedInUser.id },
        select: { id: true, email: true, name: true },
      });
      if (!user) {
        throw new AppError({
          httpCode: HttpCode.NOT_FOUND,
          description: "User not found",
        });
      }
      const url = await processor.startOnboarding({
        user,
        refreshUrl: onboardingUrl(user.id, processor.name, "connect"),
        returnUrl: onboardingUrl(user.id, processor.name, "connectComplete"),
      });
      res.redirect(url);
    } catch (e) {
      next(e);
    }
  }

  GET.apiDoc = {
    summary:
      "Redirects to the payment processor's onboarding for the logged-in user",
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
      302: { description: "Redirect to the processor's onboarding" },
      default: {
        description: "An error occurred",
        schema: { additionalProperties: true },
      },
    },
  };

  return operations;
}
