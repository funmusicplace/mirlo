import { NextFunction, Request, Response } from "express";

import { siteUserAuthenticated } from "../../../../auth/passport";
import { AppError, HttpCode } from "../../../../utils/error";
import {
  createSubsonicCredential,
  deleteSubsonicCredential,
  getSubsonicCredential,
  subsonicEnabled,
} from "../../../../utils/subsonicCredentials";

// Without SUBSONIC_SECRET the feature is off and these routes don't exist
const requireSubsonic = (_req: Request, _res: Response, next: NextFunction) => {
  if (!subsonicEnabled()) {
    next(
      new AppError({
        httpCode: 404,
        description: "Subsonic isn't turned on for this instance",
      })
    );
    return;
  }
  next();
};

// The credentials are a working password, so an admin's own session gets a
// 401 here. An admin who logs in as the user acts as that user and passes
const requireOwner = (req: Request, _res: Response, next: NextFunction) => {
  if (Number(req.params.userId) !== req.user?.id) {
    next(
      new AppError({
        httpCode: HttpCode.UNAUTHORIZED,
        description: "Can only manage your own Subsonic credentials",
      })
    );
    return;
  }
  next();
};

export default function () {
  const operations = {
    GET: [requireSubsonic, siteUserAuthenticated, requireOwner, GET],
    POST: [requireSubsonic, siteUserAuthenticated, requireOwner, POST],
    DELETE: [requireSubsonic, siteUserAuthenticated, requireOwner, DELETE],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    try {
      res.json({
        result: await getSubsonicCredential(Number(req.params.userId)),
      });
    } catch (e) {
      next(e);
    }
  }

  GET.apiDoc = {
    summary: "Shows the user's Subsonic credentials",
    parameters: [
      { in: "path", name: "userId", required: true, type: "number" },
    ],
    responses: {
      200: { description: "The credentials, or null when none exist" },
    },
  };

  async function POST(req: Request, res: Response, next: NextFunction) {
    try {
      res.json({
        result: await createSubsonicCredential(Number(req.params.userId)),
      });
    } catch (e) {
      next(e);
    }
  }

  POST.apiDoc = {
    summary: "Generates new Subsonic credentials, replacing any existing ones",
    parameters: [
      { in: "path", name: "userId", required: true, type: "number" },
    ],
    responses: { 200: { description: "The new credentials" } },
  };

  async function DELETE(req: Request, res: Response, next: NextFunction) {
    try {
      await deleteSubsonicCredential(Number(req.params.userId));
      res.json({ message: "success" });
    } catch (e) {
      next(e);
    }
  }

  DELETE.apiDoc = {
    summary: "Revokes the user's Subsonic credentials",
    parameters: [
      { in: "path", name: "userId", required: true, type: "number" },
    ],
    responses: { 200: { description: "success" } },
  };

  return operations;
}
