import { randomUUID } from "crypto";

import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";

import { revokeAllConnectedApps } from "../../auth/oidc/grants";
import logger from "../../logger";
import { sendMailQueue } from "../../queues/send-mail-queue";
import { AppError } from "../../utils/error";
import { getClient } from "../../utils/getClient";
import { deleteSubsonicCredential } from "../../utils/subsonicCredentials";

import { hashPassword, setTokens } from "./utils";

const isSameOrigin = (url: string, allowedUrl: string) => {
  try {
    return new URL(url).origin === new URL(allowedUrl).origin;
  } catch {
    return false;
  }
};

/**
 * This endpoint is pretty much only ever accessed from an external link,
 * so it should redirect to the client.
 * @param req
 * @param res
 * @param next
 * @returns
 */
export const passwordResetConfirmation = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const log = req.logger ?? logger;
  try {
    let { token } = req.params as {
      token: string;
    };
    let { id, redirectClient, accountIncomplete } = req.query as {
      redirectClient: string;
      id: string;
      accountIncomplete?: string;
    };

    const allowedClient = await getClient();
    if (!isSameOrigin(redirectClient, allowedClient.applicationUrl)) {
      return res.status(400).json({ error: "Invalid redirect URL" });
    }

    const user = await prisma.user.findFirst({
      where: {
        id: Number(id),
        passwordResetConfirmationToken: token,
      },
    });

    if (!user) {
      return res.redirect(
        redirectClient +
          `?error=${encodeURIComponent("We couldn't find that user with the given details.")}`
      );
    } else if (
      user.passwordResetConfirmationExpiration &&
      user.passwordResetConfirmationExpiration < new Date()
    ) {
      return res.redirect(
        redirectClient + `?error=${encodeURIComponent("Token expired")}`
      );
    } else {
      return res.redirect(
        redirectClient +
          `?token=${token}&id=${id}&accountIncomplete=${accountIncomplete}`
      );
    }
  } catch (e) {
    log.info(`Error with password reset ${e}`);
  }
};

export const passwordResetInitiate = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    // FIXME: should the client be changed from a URL to an id. Probably
    // And then check that the client exists in the DB.
    let { redirectClient, email, accountIncomplete } = req.body as {
      redirectClient: string;
      email: string;
      accountIncomplete: boolean;
    };
    email = email.toLowerCase();

    const user = await prisma.user.findFirst({
      where: {
        email,
      },
    });

    if (user) {
      const expirationDate = new Date();
      expirationDate.setMinutes(new Date().getMinutes() + 60);
      const token = randomUUID();
      const result = await prisma.user.update({
        where: {
          id: user.id,
        },
        data: {
          passwordResetConfirmationToken: token,
          passwordResetConfirmationExpiration: expirationDate,
        },
        select: {
          email: true,
          passwordResetConfirmationToken: true,
          id: true,
        },
      });
      const clientDomain = (await getClient()).applicationUrl;
      await sendMailQueue.add("send-mail", {
        template: "password-reset",
        message: {
          to: user.email,
        },
        locals: {
          user: result,
          host: process.env.API_DOMAIN,
          clientDomain,
          redirectClient: isSameOrigin(redirectClient, clientDomain)
            ? redirectClient
            : new URL("/password-reset", clientDomain).toString(),
          accountIncomplete,
          token,
        },
      });
    }

    return res.status(200).send({ message: "Success" });
  } catch (e) {
    console.error(e);
    res.status(500);
  }
};

export const passwordResetSetPassword = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    // FIXME: should the client be changed from a URL to an id. Probably
    // And then check that the client exists in the DB.
    let {
      password: newPassword,
      token,
      id,
    } = req.body as {
      password: string;
      id: string;
      token: string;
    };

    if (!token || !id || !newPassword) {
      return next(
        new AppError({
          httpCode: 400,
          description: "Token, id, and password are required",
        })
      );
    }

    const user = await prisma.user.findFirst({
      where: {
        id: Number(id),
        passwordResetConfirmationToken: token,
      },
    });

    if (!user) {
      return res.status(404).json({ error: "This user does not exist" });
    } else if (
      user.passwordResetConfirmationExpiration &&
      user.passwordResetConfirmationExpiration < new Date()
    ) {
      return res.status(404).json({ error: "Token expired" });
    } else {
      const updatedUser = await prisma.user.update({
        data: {
          passwordResetConfirmationToken: null,
          passwordResetConfirmationExpiration: null,
          emailConfirmationExpiration: null, // At this point we've validated that the user has an e-mail address
          emailConfirmationToken: null,
          emailBouncedAt: null,
          emailBounceReason: null,
          password: await hashPassword(newPassword),
          tokenVersion: { increment: 1 },
        },
        where: {
          id: user.id,
        },
        select: {
          email: true,
          id: true,
          tokenVersion: true,
        },
      });
      await revokeAllConnectedApps(updatedUser.id);
      await deleteSubsonicCredential(updatedUser.id);
      setTokens(res, updatedUser);
      res.status(200).json({
        message: "Success",
      });
    }
  } catch (e) {
    next(e);
  }
};
