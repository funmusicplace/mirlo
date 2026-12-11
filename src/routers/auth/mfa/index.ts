import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response, Router } from "express";

import { siteUserAuthenticated } from "../../../auth/passport";
import { AppError } from "../../../utils/error";
import {
  countRecoveryCodes,
  redeemRecoveryCode,
  replaceRecoveryCodes,
} from "../../../utils/mfa/recoveryCodes";
import {
  canDecideAdminSecondFactorRequirement,
  isAdminSecondFactorRequired,
} from "../../../utils/mfa/requirement";
import { secondFactorVerifiedUntil } from "../../../utils/mfa/session";
import { relyingParty } from "../../../utils/mfa/webauthn";
import { sendSecurityAlert } from "../../../utils/securityAlerts";
import { getSiteSettings } from "../../../utils/settings";

import {
  assertVerified,
  codeFromBody,
  factorCount,
  loadAdminAccount,
  markVerified,
  secondFactorAttemptLimiter,
} from "./account";
import totp from "./totp";
import webauthn from "./webauthn";

const router = Router();

router.use(siteUserAuthenticated);

router.get("/", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const account = await loadAdminAccount(req);
    const secondFactorRequired = await isAdminSecondFactorRequired();
    res.json({
      result: {
        verified: !!req.user?.isAdmin,
        secondFactorRequired,
        canDecideRequirement:
          await canDecideAdminSecondFactorRequirement(secondFactorRequired),
        webauthnOrigin: await relyingParty().then(
          ({ origin }) => origin,
          () => null
        ),
        verifiedUntil: secondFactorVerifiedUntil(req.user?.mfaAt),
        hasFactors: factorCount(account) > 0,
        totpEnabled: !!account.totpSecret,
        recoveryCodesRemaining: await countRecoveryCodes(account.id),
        securityKeys: account.webauthnCredentials.map(
          ({ id, name, createdAt, lastUsedAt }) => ({
            id,
            name,
            createdAt,
            lastUsedAt,
          })
        ),
      },
    });
  } catch (e) {
    next(e);
  }
});

router.post(
  "/recovery",
  secondFactorAttemptLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const account = await loadAdminAccount(req);
      const code = codeFromBody(req);
      if (
        factorCount(account) === 0 ||
        !(await redeemRecoveryCode(account.id, code))
      ) {
        throw new AppError({
          httpCode: 400,
          description: "That recovery code didn't work",
        });
      }
      markVerified(res, account);
      const recoveryCodesRemaining = await countRecoveryCodes(account.id);
      await sendSecurityAlert(req, "recoveryCodeUsed", {
        remaining: recoveryCodesRemaining,
      });
      res.json({ result: { verified: true, recoveryCodesRemaining } });
    } catch (e) {
      next(e);
    }
  }
);

router.post(
  "/recovery-codes",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      assertVerified(req);
      const account = await loadAdminAccount(req);
      const recoveryCodes = await replaceRecoveryCodes(account.id);
      await sendSecurityAlert(req, "recoveryCodesRegenerated", {});
      res.json({ result: { recoveryCodes } });
    } catch (e) {
      next(e);
    }
  }
);

router.put(
  "/requirement",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await loadAdminAccount(req);
      const { required } = req.body ?? {};
      if (typeof required !== "boolean") {
        throw new AppError({
          httpCode: 400,
          description: "required must be true or false",
        });
      }
      const current =
        (await getSiteSettings()).adminSecondFactorRequired ?? true;
      if (current === required) {
        res.json({ result: { required } });
        return;
      }
      if (!(await canDecideAdminSecondFactorRequirement(current))) {
        assertVerified(req);
      }
      await prisma.settings.updateMany({
        data: { adminSecondFactorRequired: required },
      });
      await sendSecurityAlert(
        req,
        required ? "adminSecondFactorRequired" : "adminSecondFactorNotRequired",
        {}
      );
      res.json({ result: { required } });
    } catch (e) {
      next(e);
    }
  }
);

router.use("/webauthn", webauthn);
router.use("/totp", totp);

export default router;
