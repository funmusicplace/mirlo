import prisma from "@mirlo/prisma";

import type { PayeeAccount } from "../payments/payee";
import { getPaymentProcessor } from "../payments/PaymentProcessor";
import { getDefaultCurrency } from "../settings";

export const getCurrency = async (
  profileId: number,
  account?: PayeeAccount | null
): Promise<string> => {
  const profile = await prisma.profile.findUnique({
    where: {
      id: profileId,
    },
    select: { paymentToUserId: true, userId: true },
  });
  if (profile) {
    const user = await prisma.user.findFirst({
      where: {
        id: profile.paymentToUserId ?? profile.userId,
      },
    });
    if (user?.currency) {
      return user.currency.toLowerCase();
    }
  }
  if (!account) {
    return getDefaultCurrency();
  }
  return (
    (await getPaymentProcessor(account.processor)
      .getAccountCurrency(account.accountId)
      .catch(() => null)) ?? getDefaultCurrency()
  );
};

const stripeMinimumCharges: Record<string, number> = {
  aed: 200,
  aud: 50,
  brl: 50,
  cad: 50,
  chf: 50,
  czk: 1500,
  dkk: 250,
  eur: 50,
  gbp: 30,
  hkd: 400,
  huf: 17500,
  inr: 50,
  mxn: 1000,
  myr: 200,
  nok: 300,
  nzd: 50,
  pln: 200,
  ron: 200,
  sek: 300,
  sgd: 50,
  thb: 1000,
  usd: 50,
};

export const minimumPledge = (minPledge: number, currency?: string | null) =>
  Math.max(
    minPledge,
    stripeMinimumCharges[currency?.toLowerCase() ?? ""] ?? 50
  );
