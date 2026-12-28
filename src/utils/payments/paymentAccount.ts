import prisma from "@mirlo/prisma";
import { PaymentProcessorName, Prisma, User } from "@mirlo/prisma/client";

export const paymentAccountsSelect = {
  paymentAccounts: {
    select: { processor: true, accountId: true, canReceivePayments: true },
  },
} satisfies Prisma.UserSelect;

export const paymentFlagsSelect = {
  paymentAccounts: {
    select: { processor: true, canReceivePayments: true },
  },
} satisfies Prisma.UserSelect;

export const payeeFlagsInclude = {
  user: { select: paymentFlagsSelect },
  paymentToUser: { select: paymentFlagsSelect },
} satisfies Prisma.ProfileInclude;

export const payeeInclude = {
  user: { select: paymentAccountsSelect },
  paymentToUser: { select: paymentAccountsSelect },
} satisfies Prisma.ProfileInclude;

export type PaymentAccountFlags = {
  processor: PaymentProcessorName;
  canReceivePayments?: boolean;
};

export type WithPaymentFlags =
  | (Partial<User> & { paymentAccounts?: PaymentAccountFlags[] })
  | null
  | undefined;

export type WithPaymentAccounts =
  | (Partial<User> & {
      paymentAccounts?: (PaymentAccountFlags & { accountId: string })[];
    })
  | null
  | undefined;

export const processorFromParam = (
  param: string | undefined
): PaymentProcessorName | undefined =>
  Object.values(PaymentProcessorName).find(
    (name) => name === param?.toUpperCase()
  );

export const processorDisplayNames: Record<PaymentProcessorName, string> = {
  STRIPE: "Stripe",
  PAYPAL: "PayPal",
};

export const paymentAccountResetCode = (
  processor: PaymentProcessorName,
  code: string
) => `${processor}:${code}`;

export const accountIdOf = (
  user: WithPaymentAccounts,
  processor: PaymentProcessorName
) =>
  user?.paymentAccounts?.find((account) => account.processor === processor)
    ?.accountId ?? null;

export const storedStripeAccount = (accountId: string | null | undefined) =>
  accountId ? { processor: PaymentProcessorName.STRIPE, accountId } : undefined;

export const payeeStripeAccountId = (payees: {
  profile: { user: WithPaymentAccounts; paymentToUser?: WithPaymentAccounts };
}) =>
  accountIdOf(
    payees.profile.paymentToUser ?? payees.profile.user,
    PaymentProcessorName.STRIPE
  );

export const withoutPaymentAccounts = <T extends WithPaymentFlags>(user: T) => {
  if (!user) {
    return user;
  }
  const { paymentAccounts: _, ...rest } = user;
  return rest;
};

export const findAccountId = async (
  userId: number,
  processor: PaymentProcessorName
) => {
  const account = await prisma.paymentAccount.findUnique({
    where: { userId_processor: { userId, processor } },
    select: { accountId: true },
  });
  return account?.accountId ?? null;
};

export const setPaymentAccount = (
  userId: number,
  processor: PaymentProcessorName,
  accountId: string | null
) =>
  prisma.$transaction(async (tx) => {
    const where = { userId_processor: { userId, processor } };
    const current = await tx.paymentAccount.findUnique({ where });
    if ((current?.accountId ?? null) === accountId) {
      return;
    }
    if (accountId) {
      await tx.paymentAccount.upsert({
        where,
        create: { userId, processor, accountId },
        update: { accountId, canReceivePayments: false },
      });
    } else {
      await tx.paymentAccount.delete({ where });
    }
  });

export const withStripeAccountId = <T extends WithPaymentAccounts & object>(
  user: T
) => {
  const { paymentAccounts, ...rest } = user;
  return {
    ...rest,
    stripeAccountId: accountIdOf(
      { paymentAccounts },
      PaymentProcessorName.STRIPE
    ),
  };
};

export const hasPaymentAccount = {
  paymentAccounts: { some: {} },
} satisfies Prisma.UserWhereInput;
