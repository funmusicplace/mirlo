// Provider-neutral payment interface.
import { PaymentProcessorName, Prisma } from "@mirlo/prisma/client";

import { AppError } from "../error";
import { SettingsType } from "../settings";

export type CreatePaymentArgs = {
  amount: number;
  currency: string;
  accountId: string;
  applicationFeeAmount: number;
  metadata: Record<string, string>;
};

export type CreateSubscriptionSetupArgs = {
  tierId: number;
  profileId: number;
  accountId: string;
  amount: number;
  currency: string;
  userEmail: string;
  userId?: string;
  userName?: string;
  checkoutId?: string;
};

export type CreatePledgeSetupArgs = {
  fundraiserId: number;
  profileId: number;
  accountId: string;
  amount: number;
  currency: string;
  userEmail: string;
  userId?: string;
  message?: string;
  checkoutId?: string;
};

export type ShippingAddress = {
  name?: string;
  address: Record<string, unknown>;
};

export type DeferredQuote = {
  mode: "payment" | "setup";
  amount?: number;
  currency: string;
  stripeAccountId: string;
  requiresShipping: boolean;
  allowedCountries?: string[];
  interval?: "MONTH" | "YEAR";
  replacesSubscription?: boolean;
};

export type UpdateSubscriptionTierArgs = {
  subscriptionKey: string;
  accountId: string;
  tier: Prisma.ProfileSubscriptionTierGetPayload<{
    include: { profile: true };
  }>;
  amount: number;
  currency: string;
};

export interface PaymentProcessor {
  readonly name: PaymentProcessorName;

  refresh(): Promise<void>;

  isConfigured(settings: SettingsType): boolean;

  listAccountStatuses(): AsyncIterable<PaymentAccountStatus>;

  getAccountStatus(accountId: string): Promise<PaymentAccountStatus | null>;

  getAccountCurrency(accountId: string): Promise<string | null>;

  startOnboarding(args: OnboardingArgs): Promise<string>;

  completeOnboarding?(userId: number): Promise<string | null>;

  checkout?: CheckoutPayments;

  recurring?: RecurringPayments;

  terminal?: TerminalPayments;
}

export interface CheckoutPayments {
  createOnlinePayment(
    args: CreatePaymentArgs
  ): Promise<{ id: string; clientSecret: string | null }>;

  getStatus(args: {
    id: string;
    accountId: string;
  }): Promise<PaymentStatusResult>;

  cancel(args: {
    id: string;
    accountId: string;
    readerId?: string;
  }): Promise<{ id: string; status: string }>;
}

export interface RecurringPayments {
  createOnlineSubscriptionSetup(
    args: CreateSubscriptionSetupArgs & {
      oldTierId?: number;
      oldStripeSubscriptionKey?: string;
      shippingAddress?: ShippingAddress;
    }
  ): Promise<{ setupIntentId: string; clientSecret: string | null }>;

  createOnlinePledgeSetup(
    args: CreatePledgeSetupArgs
  ): Promise<{ setupIntentId: string; clientSecret: string | null }>;

  updateSubscriptionTier(
    args: UpdateSubscriptionTierArgs
  ): Promise<{ nextBillingDate?: Date }>;

  createSubscriptionPaymentMethodSetup(args: {
    subscriptionKey: string;
    accountId: string;
  }): Promise<{ setupIntentId: string; clientSecret: string | null }>;

  cancelSubscription(args: {
    subscriptionKey: string;
    accountId: string;
    atPeriodEnd: boolean;
  }): Promise<void>;
}

export interface TerminalPayments {
  createTerminalPayment(
    args: CreatePaymentArgs & { readerId: string }
  ): Promise<{ id: string }>;

  createTerminalSubscriptionSetup(
    args: CreateSubscriptionSetupArgs & { readerId: string }
  ): Promise<{ setupIntentId: string }>;

  listReaders(args: { accountId: string }): Promise<TerminalReader[]>;
}

export type TerminalReader = {
  id: string;
  label: string | null;
  deviceType: string;
  status: string | null;
};

export type PaymentAccountStatus = {
  accountId: string;
  canReceivePayments: boolean;
  email?: string | null;
  currency?: string | null;
  scopes?: string[];
  problems?: string[];
};

export type OnboardingArgs = {
  user: { id: number; email: string; name: string | null };
  returnUrl: string;
  refreshUrl: string;
};

export type PaymentStatusResult = {
  id: string;
  status: string;
  profileId: string | null;
  error: string | null;
};

import { PayPalPaymentProcessor } from "./paypalProcessor";
import { StripePaymentProcessor } from "./stripeProcessor";

let processors: PaymentProcessor[] | undefined;

export const getPaymentProcessors = (): PaymentProcessor[] =>
  (processors ??= [new StripePaymentProcessor(), new PayPalPaymentProcessor()]);

export const getPaymentProcessor = (
  name: PaymentProcessorName
): PaymentProcessor => {
  const processor = getPaymentProcessors().find((p) => p.name === name);
  if (!processor) {
    throw new AppError({
      httpCode: 400,
      description: `${name} payments aren't available on this instance`,
    });
  }
  return processor;
};

export const getPaymentCapability = <
  K extends "checkout" | "recurring" | "terminal",
>(
  name: PaymentProcessorName,
  capability: K
): NonNullable<PaymentProcessor[K]> => {
  const methods = getPaymentProcessor(name)[capability];
  if (!methods) {
    throw new AppError({
      httpCode: 400,
      description: `${name} doesn't support ${capability} payments`,
    });
  }
  return methods;
};
