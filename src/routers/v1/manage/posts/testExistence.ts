import { NextFunction, Request, Response } from "express";

import { userAuthenticated } from "../../../../auth/passport";
import { isPostSlugTaken } from "../../../../utils/post";

type Query = {
  urlSlug?: string;
  artistId?: string;
  forPostId?: string;
};

export default function () {
  const operations = {
    GET: [userAuthenticated, GET],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    const {
      urlSlug,
      artistId: profileId,
      forPostId,
    } = req.query as unknown as Query;
    try {
      const exists = await isPostSlugTaken(
        urlSlug ?? "",
        Number(profileId),
        forPostId ? Number(forPostId) : undefined
      );
      res.status(200);
      res.json({ result: { exists } });
    } catch (e) {
      next(e);
    }
  }

  return operations;
}
