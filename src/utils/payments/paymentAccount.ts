import prisma from "@mirlo/prisma";
import { PaymentProcessorName, Prisma } from "@mirlo/prisma/client";

export const stripeAccountSelect = {
  paymentAccounts: {
    where: { processor: PaymentProcessorName.STRIPE },
    select: { accountId: true },
  },
} satisfies Prisma.UserSelect;

export type WithStripeAccount =
  { paymentAccounts?: { accountId: string }[] } | null | undefined;

export const stripeAccountIdOf = (user: WithStripeAccount) =>
  user?.paymentAccounts?.[0]?.accountId ?? null;

export const findStripeAccountId = async (userId: number) => {
  const account = await prisma.paymentAccount.findUnique({
    where: {
      userId_processor: { userId, processor: PaymentProcessorName.STRIPE },
    },
    select: { accountId: true },
  });
  return account?.accountId ?? null;
};

export const setStripeAccountId = async (
  userId: number,
  accountId: string | null
) => {
  const current = await findStripeAccountId(userId);
  if (current === accountId) {
    return;
  }
  await prisma.paymentAccount.deleteMany({
    where: { userId, processor: PaymentProcessorName.STRIPE },
  });
  await prisma.user.update({
    where: { id: userId },
    data: { stripeAccountId: accountId, canReceivePayments: false },
  });
  if (accountId) {
    await prisma.paymentAccount.create({
      data: { userId, processor: PaymentProcessorName.STRIPE, accountId },
    });
  }
};

export const withStripeAccountId = <T extends WithStripeAccount & object>(
  user: T
) => {
  const { paymentAccounts, ...rest } = user;
  return { ...rest, stripeAccountId: stripeAccountIdOf({ paymentAccounts }) };
};

export const hasStripeAccount = {
  paymentAccounts: { some: { processor: PaymentProcessorName.STRIPE } },
} satisfies Prisma.UserWhereInput;
