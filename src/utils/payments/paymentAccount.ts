import prisma from "@mirlo/prisma";
import { PaymentProcessorName, Prisma, User } from "@mirlo/prisma/client";

import { resolvePayee } from "./payee";

export const paymentAccountsSelect = {
  paymentAccounts: { select: { processor: true, accountId: true } },
} satisfies Prisma.UserSelect;

export const payeeInclude = {
  user: { select: paymentAccountsSelect },
  paymentToUser: { select: paymentAccountsSelect },
} satisfies Prisma.ProfileInclude;

export type WithPaymentAccounts =
  | (Partial<User> & {
      paymentAccounts?: {
        processor: PaymentProcessorName;
        accountId: string;
      }[];
    })
  | null
  | undefined;

export const accountIdOf = (
  user: WithPaymentAccounts,
  processor: PaymentProcessorName
) =>
  user?.paymentAccounts?.find((account) => account.processor === processor)
    ?.accountId ?? null;

export type PaymentPurpose = "oneOff" | "recurring" | "terminal";

const processorPreference: Record<PaymentPurpose, PaymentProcessorName[]> = {
  oneOff: [PaymentProcessorName.STRIPE],
  recurring: [PaymentProcessorName.STRIPE],
  terminal: [PaymentProcessorName.STRIPE],
};

export const payeeAccount = (
  payees: Parameters<
    typeof resolvePayee<
      WithPaymentAccounts,
      WithPaymentAccounts,
      WithPaymentAccounts
    >
  >[0],
  purpose: PaymentPurpose
) => {
  const payee = resolvePayee(payees);
  for (const processor of processorPreference[purpose]) {
    const accountId = accountIdOf(payee, processor);
    if (accountId) {
      return { processor, accountId };
    }
  }
  return null;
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
    if (processor === PaymentProcessorName.STRIPE) {
      await tx.user.update({
        where: { id: userId },
        data: { stripeAccountId: accountId, canReceivePayments: false },
      });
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

export const hasPaymentAccount = (processor: PaymentProcessorName) =>
  ({
    paymentAccounts: { some: { processor } },
  }) satisfies Prisma.UserWhereInput;
