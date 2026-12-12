import { NextFunction, Request, Response } from "express";

import {
  siteUserAuthenticated,
  userHasPermission,
} from "../../../../auth/passport";
import {
  createSubsonicCredential,
  deleteSubsonicCredential,
  getSubsonicCredential,
  subsonicEnabled,
} from "../../../../utils/subsonicCredentials";

// Without SUBSONIC_SECRET the feature is off and these routes don't exist. The
// account page asks on every visit, and an AppError would be reported to
// Sentry each time, so the 404 is answered here
const requireSubsonic = (_req: Request, res: Response, next: NextFunction) => {
  if (!subsonicEnabled()) {
    res
      .status(404)
      .json({ error: "Subsonic isn't turned on for this instance" });
    return;
  }
  next();
};

export default function () {
  const operations = {
    GET: [
      requireSubsonic,
      siteUserAuthenticated,
      userHasPermission("owner"),
      GET,
    ],
    POST: [
      requireSubsonic,
      siteUserAuthenticated,
      userHasPermission("owner"),
      POST,
    ],
    DELETE: [
      requireSubsonic,
      siteUserAuthenticated,
      userHasPermission("owner"),
      DELETE,
    ],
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
