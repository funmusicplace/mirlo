import prisma from "@mirlo/prisma";

import logger from "../../logger";
import {
  disableUnlistedPaymentAccounts,
  recordPaymentAccountStatus,
} from "../../utils/paymentAccountStatus";
import {
  getPaymentProcessors,
  PaymentProcessor,
} from "../../utils/payments/PaymentProcessor";

type Summary = { matched: number; updated: number };

const syncProcessor = async (processor: PaymentProcessor, summary: Summary) => {
  await processor.refresh();
  const listed = new Set<string>();
  for await (const status of processor.listAccountStatuses()) {
    listed.add(status.accountId);
    const { found, updated } = await recordPaymentAccountStatus(
      processor.name,
      status.accountId,
      status.canReceivePayments
    );
    summary.matched += found ? 1 : 0;
    summary.updated += updated ? 1 : 0;
  }
  summary.updated += await disableUnlistedPaymentAccounts(
    processor.name,
    listed
  );
};

const syncPaymentAccountStatuses = async () => {
  const processors = getPaymentProcessors();
  const accountCount = await prisma.paymentAccount.count({
    where: {
      processor: { in: processors.map((processor) => processor.name) },
      user: { deletedAt: null },
    },
  });

  const summary: Summary & { accounts: number; error?: string } = {
    accounts: accountCount,
    matched: 0,
    updated: 0,
  };
  const errors: string[] = [];

  for (const processor of processors) {
    const matchedBefore = summary.matched;
    try {
      await syncProcessor(processor, summary);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      errors.push(
        `${processor.name} stopped after ${summary.matched - matchedBefore} accounts: ${message}`
      );
    }
  }

  if (errors.length) {
    summary.error = errors.join("; ");
    logger.error(`syncPaymentAccountStatuses: ${summary.error}`);
    return summary;
  }

  logger.info(
    `syncPaymentAccountStatuses: ${summary.accounts} payment accounts, ${summary.matched} matched at the processor, ${summary.updated} updated`
  );
  return summary;
};

export default syncPaymentAccountStatuses;
