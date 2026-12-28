import prisma from "@mirlo/prisma";
import { PaymentProcessorName } from "@mirlo/prisma/client";

import { getPaymentProcessor } from "./payments/PaymentProcessor";
import { applyTrustSignal } from "./trustLevel";

export const recordPaymentAccountStatus = async (
  processor: PaymentProcessorName,
  accountId: string,
  canReceivePayments: boolean
) => {
  const accounts = await prisma.paymentAccount.findMany({
    where: { processor, accountId },
    select: { id: true, userId: true },
  });
  let updated = 0;
  for (const account of accounts) {
    const result = await prisma.paymentAccount.updateMany({
      where: {
        id: account.id,
        canReceivePayments: { not: canReceivePayments },
      },
      data: { canReceivePayments },
    });
    updated += result.count;
    if (result.count > 0 && canReceivePayments) {
      await applyTrustSignal(account.userId, "PAYMENT_ACCOUNT_VERIFIED");
    }
  }
  return { found: accounts.length > 0, updated: updated > 0 };
};

export const refreshPaymentAccountStatus = async (
  userId: number,
  processor: PaymentProcessorName
) => {
  const account = await prisma.paymentAccount.findUnique({
    where: { userId_processor: { userId, processor } },
    select: { accountId: true },
  });
  if (!account) {
    return null;
  }
  const status = await getPaymentProcessor(processor).getAccountStatus(
    account.accountId
  );
  await recordPaymentAccountStatus(
    processor,
    account.accountId,
    status?.canReceivePayments ?? false
  );
  return status;
};

export const disableUnlistedPaymentAccounts = async (
  processor: PaymentProcessorName,
  listedAccountIds: Set<string>
) => {
  const enabled = await prisma.paymentAccount.findMany({
    where: { processor, canReceivePayments: true },
    select: { id: true, accountId: true },
  });
  const unlisted = enabled.filter(
    (account) => !listedAccountIds.has(account.accountId)
  );
  if (unlisted.length === 0) {
    return 0;
  }
  const { count } = await prisma.paymentAccount.updateMany({
    where: { id: { in: unlisted.map((account) => account.id) } },
    data: { canReceivePayments: false },
  });
  return count;
};
