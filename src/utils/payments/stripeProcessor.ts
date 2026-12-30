// Stripe implementation of the PaymentProcessor interface.
import { PaymentProcessorName } from "@mirlo/prisma/client";
import Stripe from "stripe";

import logger from "../../logger";
import { AppError } from "../error";
import { SettingsType } from "../settings";
import stripe, {
  createOnlinePaymentIntent,
  findActiveSubscription,
  findOrCreateStripeCustomer,
  hasStripeCredentials,
  isMissingAccount,
  refreshStripeClient,
  repriceStripeSubscription,
} from "../stripe";
import { getIntentStatus } from "../stripe/status";
import {
  createTerminalPaymentIntent,
  processPaymentOnReader,
  createAndDispatchTerminalSetupIntent,
  cancelIntent,
  cancelReaderActionForIntent,
  listTerminalReaders,
} from "../stripe/terminal";

import { findAccountId, setPaymentAccount } from "./paymentAccount";
import {
  CheckoutPayments,
  OnboardingArgs,
  PaymentProcessor,
  RecurringPayments,
  TerminalPayments,
  CreatePaymentArgs,
  CreatePledgeSetupArgs,
  CreateSubscriptionSetupArgs,
  UpdateSubscriptionTierArgs,
  PaymentAccountStatus,
  PaymentStatusResult,
  ShippingAddress,
  TerminalReader,
} from "./PaymentProcessor";

const assertAccountReachable = async (accountId: string) => {
  try {
    await stripe.accounts.retrieve(accountId);
  } catch (e) {
    if (isMissingAccount(e)) {
      throw new AppError({
        httpCode: 403,
        description:
          "Unable to access Stripe account. The API key may not have permission to access this account or the account may have been deleted.",
      });
    }
    throw new AppError({
      httpCode: 500,
      description:
        "Failed to retrieve Stripe account information. Please try again later.",
    });
  }
};

const subscriptionNeedsCheckout = () =>
  new AppError({
    httpCode: 409,
    description:
      "This subscription needs new payment details, so the tier has to be chosen through checkout",
  });

export class StripePaymentProcessor implements PaymentProcessor {
  readonly name = PaymentProcessorName.STRIPE;

  async refresh(): Promise<void> {
    await refreshStripeClient();
  }

  isConfigured(settings: SettingsType): boolean {
    return hasStripeCredentials(settings.settings?.stripe);
  }

  async *listAccountStatuses(): AsyncIterable<PaymentAccountStatus> {
    for await (const account of stripe.accounts.list({ limit: 100 })) {
      yield {
        accountId: account.id,
        canReceivePayments: !!account.charges_enabled,
      };
    }
  }

  async getAccountStatus(
    accountId: string
  ): Promise<PaymentAccountStatus | null> {
    try {
      const account = await stripe.accounts.retrieve(accountId);
      return { accountId, canReceivePayments: !!account.charges_enabled };
    } catch (e) {
      if (isMissingAccount(e)) {
        return null;
      }
      throw e;
    }
  }

  async getAccountCurrency(accountId: string): Promise<string | null> {
    try {
      const account = await stripe.accounts.retrieve(accountId);
      return account.default_currency ?? null;
    } catch {
      return null;
    }
  }

  async startOnboarding({ user, returnUrl, refreshUrl }: OnboardingArgs) {
    let accountId = await findAccountId(user.id, PaymentProcessorName.STRIPE);
    logger.info(
      `Connecting ${user.id} to Stripe. Have existing account: ${!!accountId} ${accountId}`
    );
    if (!accountId) {
      const account = await stripe.accounts.create({
        type: "standard",
        email: user.email,
        business_profile: { name: user.name ?? "" },
      });
      await setPaymentAccount(user.id, PaymentProcessorName.STRIPE, account.id);
      accountId = account.id;
      logger.info(`Created new stripe account ${account.id}`);
    }
    await assertAccountReachable(accountId);
    const accountLink = await stripe.accountLinks.create({
      account: accountId,
      refresh_url: refreshUrl,
      return_url: returnUrl,
      type: "account_onboarding", // FIXME: is it ever possible to pass "account_update" here?
    });
    logger.info(`Generated Stripe account link`);
    return accountLink.url;
  }

  readonly checkout: CheckoutPayments = {
    async createOnlinePayment({
      amount,
      currency,
      accountId,
      applicationFeeAmount,
      metadata,
    }: CreatePaymentArgs): Promise<{
      id: string;
      clientSecret: string | null;
    }> {
      const paymentIntent = await createOnlinePaymentIntent({
        amount,
        currency,
        stripeAccountId: accountId,
        applicationFeeAmount,
        metadata,
      });
      return {
        id: paymentIntent.id,
        clientSecret: paymentIntent.client_secret,
      };
    },

    async getStatus({
      id,
      accountId,
    }: {
      id: string;
      accountId: string;
    }): Promise<PaymentStatusResult> {
      return getIntentStatus({ id, stripeAccountId: accountId });
    },

    async cancel({
      id,
      accountId,
      readerId,
    }: {
      id: string;
      accountId: string;
      readerId?: string;
    }): Promise<{ id: string; status: string }> {
      if (readerId) {
        await cancelReaderActionForIntent({
          readerId,
          intentId: id,
          stripeAccountId: accountId,
        });
      }
      const intent = await cancelIntent({ id, stripeAccountId: accountId });
      return { id: intent.id, status: intent.status };
    },
  };

  readonly recurring: RecurringPayments = {
    async createOnlineSubscriptionSetup({
      tierId,
      profileId,
      accountId,
      amount,
      currency,
      userEmail,
      userId,
      userName,
      oldTierId,
      oldStripeSubscriptionKey,
      shippingAddress,
      checkoutId,
    }: CreateSubscriptionSetupArgs & {
      oldTierId?: number;
      oldStripeSubscriptionKey?: string;
      shippingAddress?: ShippingAddress;
    }): Promise<{ setupIntentId: string; clientSecret: string | null }> {
      const setupIntent = await stripe.setupIntents.create(
        {
          automatic_payment_methods: { enabled: true },
          usage: "off_session",
          metadata: {
            tierId: String(tierId),
            artistId: String(profileId),
            stripeAccountId: accountId,
            amount: String(amount),
            currency,
            userEmail,
            ...(userId && { userId }),
            ...(userName?.trim() && { userName: userName.trim() }),
            ...(oldTierId !== undefined && { oldTierId: String(oldTierId) }),
            ...(oldStripeSubscriptionKey && { oldStripeSubscriptionKey }),
            ...(shippingAddress && {
              shippingAddress: JSON.stringify(shippingAddress),
            }),
            ...(checkoutId && { checkoutId }),
          },
        },
        { stripeAccount: accountId }
      );

      return {
        setupIntentId: setupIntent.id,
        clientSecret: setupIntent.client_secret,
      };
    },

    async createOnlinePledgeSetup({
      fundraiserId,
      profileId,
      accountId,
      amount,
      currency,
      userEmail,
      userId,
      message,
      checkoutId,
    }: CreatePledgeSetupArgs): Promise<{
      setupIntentId: string;
      clientSecret: string | null;
    }> {
      const customer = await findOrCreateStripeCustomer(
        accountId,
        userId ? Number(userId) : undefined,
        userEmail
      );

      const setupIntent = await stripe.setupIntents.create(
        {
          customer: customer.id,
          automatic_payment_methods: { enabled: true },
          usage: "off_session",
          metadata: {
            fundraiserId: String(fundraiserId),
            artistId: String(profileId),
            stripeAccountId: accountId,
            userEmail,
            paymentIntentAmount: String(amount),
            currency,
            ...(userId && { userId }),
            ...(message && !checkoutId && { message }),
            ...(checkoutId && { checkoutId }),
          },
        },
        { stripeAccount: accountId }
      );

      return {
        setupIntentId: setupIntent.id,
        clientSecret: setupIntent.client_secret,
      };
    },

    async updateSubscriptionTier({
      subscriptionKey,
      accountId,
      tier,
      amount,
      currency,
    }: UpdateSubscriptionTierArgs): Promise<{ nextBillingDate?: Date }> {
      const subscription = await findActiveSubscription(
        accountId,
        subscriptionKey
      );
      if (!subscription) {
        throw subscriptionNeedsCheckout();
      }
      try {
        return await repriceStripeSubscription({
          subscription,
          accountId,
          tier,
          amount,
          currency,
          paymentBehavior: "error_if_incomplete",
        });
      } catch (e) {
        if (e instanceof Stripe.errors.StripeCardError) {
          throw subscriptionNeedsCheckout();
        }
        throw e;
      }
    },

    async createSubscriptionPaymentMethodSetup({
      subscriptionKey,
      accountId,
    }: {
      subscriptionKey: string;
      accountId: string;
    }): Promise<{ setupIntentId: string; clientSecret: string | null }> {
      const subscription = await stripe.subscriptions.retrieve(
        subscriptionKey,
        {
          stripeAccount: accountId,
        }
      );
      const customerId =
        typeof subscription.customer === "string"
          ? subscription.customer
          : subscription.customer.id;

      const setupIntent = await stripe.setupIntents.create(
        {
          customer: customerId,
          automatic_payment_methods: { enabled: true },
          usage: "off_session",
          metadata: {
            subscriptionKey,
            stripeAccountId: accountId,
          },
        },
        { stripeAccount: accountId }
      );

      return {
        setupIntentId: setupIntent.id,
        clientSecret: setupIntent.client_secret,
      };
    },

    async cancelSubscription({
      subscriptionKey,
      accountId,
      atPeriodEnd,
    }: {
      subscriptionKey: string;
      accountId: string;
      atPeriodEnd: boolean;
    }): Promise<void> {
      if (atPeriodEnd) {
        logger.info(
          `Setting stripe subscription (${subscriptionKey}) to cancel at period end.`
        );
        await stripe.subscriptions.update(
          subscriptionKey,
          { cancel_at_period_end: true },
          { stripeAccount: accountId }
        );
      } else {
        logger.info(
          `Setting stripe subscription (${subscriptionKey}) to cancel immediately.`
        );
        await stripe.subscriptions.cancel(subscriptionKey, {
          stripeAccount: accountId,
        });
      }
    },
  };

  readonly terminal: TerminalPayments = {
    async createTerminalPayment({
      amount,
      currency,
      accountId,
      applicationFeeAmount,
      metadata,
      readerId,
    }: CreatePaymentArgs & { readerId: string }): Promise<{ id: string }> {
      const paymentIntent = await createTerminalPaymentIntent({
        totalAmount: amount,
        currency,
        stripeAccountId: accountId,
        applicationFeeAmount,
        metadata,
      });
      try {
        await processPaymentOnReader({
          readerId,
          paymentIntentId: paymentIntent.id,
          stripeAccountId: accountId,
        });
      } catch (e) {
        // Reader offline/busy — don't leave the intent dangling in
        // requires_payment_method.
        await cancelIntent({
          id: paymentIntent.id,
          stripeAccountId: accountId,
        }).catch(() => {});
        throw e;
      }
      return { id: paymentIntent.id };
    },

    async createTerminalSubscriptionSetup({
      readerId,
      tierId,
      profileId,
      accountId,
      amount,
      currency,
      userEmail,
      userId,
    }: CreateSubscriptionSetupArgs & {
      readerId: string;
    }): Promise<{ setupIntentId: string }> {
      return createAndDispatchTerminalSetupIntent({
        readerId,
        tierId,
        profileId,
        stripeAccountId: accountId,
        amount,
        currency,
        userEmail,
        userId,
      });
    },

    async listReaders({
      accountId,
    }: {
      accountId: string;
    }): Promise<TerminalReader[]> {
      const readers = await listTerminalReaders({
        stripeAccountId: accountId,
      });
      return readers.map((r) => ({
        id: r.id,
        label: r.label ?? null,
        deviceType: r.device_type,
        status: r.status ?? null,
      }));
    },
  };
}
