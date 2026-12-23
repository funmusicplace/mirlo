import prisma from "@mirlo/prisma";
import { PaymentProcessorName } from "@mirlo/prisma/client";

import { applyTrustSignal } from "./trustLevel";

export const recordPaymentAccountStatus = async (
  processor: PaymentProcessorName,
  accountId: string,
  canReceivePayments: boolean
) => {
  const account = await prisma.paymentAccount.findUnique({
    where: { processor_accountId: { processor, accountId } },
    select: { id: true, userId: true },
  });
  if (!account) {
    return { found: false, updated: false };
  }
  const updated = await prisma.paymentAccount.updateMany({
    where: { id: account.id, canReceivePayments: { not: canReceivePayments } },
    data: { canReceivePayments },
  });
  if (updated.count > 0 && processor === PaymentProcessorName.STRIPE) {
    await prisma.user.update({
      where: { id: account.userId },
      data: { canReceivePayments },
    });
  }
  if (updated.count > 0 && canReceivePayments) {
    await applyTrustSignal(account.userId, "PAYMENT_ACCOUNT_VERIFIED");
  }
  return { found: true, updated: updated.count > 0 };
};
