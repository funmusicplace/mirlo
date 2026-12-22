import prisma from "@mirlo/prisma";
import { PaymentProcessorName } from "@mirlo/prisma/client";

import logger from "../../logger";
import { recordPaymentAccountStatus } from "../../utils/paymentAccountStatus";
import { getPaymentProcessor } from "../../utils/payments/PaymentProcessor";

const syncPaymentAccountStatuses = async () => {
  const accountCount = await prisma.paymentAccount.count({
    where: {
      processor: PaymentProcessorName.STRIPE,
      user: { deletedAt: null },
    },
  });

  const summary: {
    users: number;
    matched: number;
    updated: number;
    error?: string;
  } = { users: accountCount, matched: 0, updated: 0 };

  try {
    const processor = getPaymentProcessor(PaymentProcessorName.STRIPE);
    await processor.refresh();
    for await (const status of processor.listAccountStatuses()) {
      const { found, updated } = await recordPaymentAccountStatus(
        processor.name,
        status.accountId,
        status.canReceivePayments
      );
      summary.matched += found ? 1 : 0;
      summary.updated += updated ? 1 : 0;
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    summary.error = `stopped after ${summary.matched} accounts: ${message}`;
    logger.error(`syncPaymentAccountStatuses: ${summary.error}`);
    return summary;
  }

  logger.info(
    `syncPaymentAccountStatuses: ${summary.users} users with a payment account, ${summary.matched} matched at the processor, ${summary.updated} updated`
  );
  return summary;
};

export default syncPaymentAccountStatuses;
