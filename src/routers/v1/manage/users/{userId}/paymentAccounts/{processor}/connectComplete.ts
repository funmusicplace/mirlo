import { Request, Response } from "express";

import logger from "../../../../../../../logger";
import { getClient } from "../../../../../../../utils/getClient";
import { refreshPaymentAccountStatus } from "../../../../../../../utils/paymentAccountStatus";
import { processorFromParam } from "../../../../../../../utils/payments/paymentAccount";

export default function () {
  const operations = {
    GET: [GET],
  };

  async function GET(req: Request, res: Response) {
    const processor = processorFromParam(req.params.processor);
    if (processor) {
      await refreshPaymentAccountStatus(
        Number(req.params.userId),
        processor
      ).catch((e) => logger.error(e));
    }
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
