import { Request, Response } from "express";

import logger from "../../../../../../logger";
import { getClient } from "../../../../../../utils/getClient";

export default function () {
  const operations = {
    GET: [GET],
  };

  async function GET(req: Request, res: Response) {
    try {
      const client = await getClient();

      res.redirect(`${client?.applicationUrl}/manage?stripeConnect=done`);
    } catch (e) {
      logger.error(e);
      res.json({
        error: `Stripe Connect encountered a problem`,
      });
    }
  }

  return operations;
}
