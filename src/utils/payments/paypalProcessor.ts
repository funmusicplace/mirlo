import prisma from "@mirlo/prisma";
import { PaymentProcessorName } from "@mirlo/prisma/client";

import { AppError, HttpCode } from "../error";
import { isPayPalEnabled } from "../paypal";
import {
  clearPayPalToken,
  payPalCredentials,
  PayPalError,
  payPalRequest,
} from "../paypal/request";
import { getSiteSettings, SettingsType } from "../settings";

import {
  OnboardingArgs,
  PaymentAccountStatus,
  PaymentProcessor,
} from "./PaymentProcessor";

export const PAYPAL_FEATURES = [
  "PAYMENT",
  "REFUND",
  "PARTNER_FEE",
  "ACCESS_MERCHANT_INFORMATION",
];

type PartnerReferral = { links?: { rel: string; href: string }[] };

type TrackedMerchant = { merchant_id?: string };

type MerchantIntegration = {
  merchant_id: string;
  payments_receivable?: boolean;
  primary_email_confirmed?: boolean;
  primary_email?: string;
  primary_currency?: string;
  oauth_integrations?: {
    oauth_third_party?: { partner_client_id?: string; scopes?: string[] }[];
  }[];
};

const merchantIntegrationsPath = async (suffix: string) => {
  const { partnerMerchantId } = payPalCredentials(await getSiteSettings());
  return `/v1/customer/partners/${encodeURIComponent(
    partnerMerchantId
  )}/merchant-integrations${suffix}`;
};

const grantedScopes = (integration: MerchantIntegration, clientId: string) =>
  (integration.oauth_integrations ?? [])
    .flatMap((oauth) => oauth.oauth_third_party ?? [])
    .filter((party) => party.partner_client_id === clientId)
    .flatMap((party) => party.scopes ?? []);

export const payPalAccountStatus = (
  integration: MerchantIntegration,
  clientId: string
): PaymentAccountStatus => {
  const scopes = grantedScopes(integration, clientId);
  const problems = [
    ...(integration.primary_email_confirmed ? [] : ["emailNotConfirmed"]),
    ...(integration.payments_receivable ? [] : ["paymentsNotReceivable"]),
    ...(scopes.length > 0 ? [] : ["permissionsMissing"]),
  ];
  return {
    accountId: integration.merchant_id,
    canReceivePayments: problems.length === 0,
    email: integration.primary_email ?? null,
    currency: integration.primary_currency?.toLowerCase() ?? null,
    scopes,
    problems,
  };
};

export class PayPalPaymentProcessor implements PaymentProcessor {
  readonly name = PaymentProcessorName.PAYPAL;

  async refresh() {
    clearPayPalToken();
  }

  isConfigured(settings: SettingsType) {
    return isPayPalEnabled(settings);
  }

  async *listAccountStatuses(): AsyncIterable<PaymentAccountStatus> {
    if (!isPayPalEnabled(await getSiteSettings())) {
      return;
    }
    const accounts = await prisma.paymentAccount.findMany({
      where: { processor: PaymentProcessorName.PAYPAL },
      select: { accountId: true },
      distinct: ["accountId"],
    });
    for (const { accountId } of accounts) {
      const status = await this.getAccountStatus(accountId);
      if (status) {
        yield status;
      }
    }
  }

  async getAccountStatus(
    accountId: string
  ): Promise<PaymentAccountStatus | null> {
    try {
      const { body, credentials } = await payPalRequest<MerchantIntegration>(
        "GET",
        await merchantIntegrationsPath(`/${encodeURIComponent(accountId)}`)
      );
      return payPalAccountStatus(body, credentials.clientId);
    } catch (e) {
      if (e instanceof PayPalError && e.status === 404) {
        return null;
      }
      throw e;
    }
  }

  async getAccountCurrency(accountId: string): Promise<string | null> {
    const status = await this.getAccountStatus(accountId).catch(() => null);
    return status?.currency ?? null;
  }

  async startOnboarding({ user, returnUrl }: OnboardingArgs) {
    const { body } = await payPalRequest<PartnerReferral>(
      "POST",
      "/v2/customer/partner-referrals",
      {
        email: user.email,
        tracking_id: String(user.id),
        partner_config_override: { return_url: returnUrl },
        operations: [
          {
            operation: "API_INTEGRATION",
            api_integration_preference: {
              rest_api_integration: {
                integration_method: "PAYPAL",
                integration_type: "THIRD_PARTY",
                third_party_details: { features: PAYPAL_FEATURES },
              },
            },
          },
        ],
        products: ["EXPRESS_CHECKOUT"],
        legal_consents: [{ type: "SHARE_DATA_CONSENT", granted: true }],
      }
    );
    const url = body.links?.find((link) => link.rel === "action_url")?.href;
    if (!url) {
      throw new AppError({
        httpCode: HttpCode.INTERNAL_SERVER_ERROR,
        description: "PayPal didn't return a sign-up link",
      });
    }
    return url;
  }

  async completeOnboarding(userId: number) {
    try {
      const { body } = await payPalRequest<TrackedMerchant>(
        "GET",
        await merchantIntegrationsPath(
          `?tracking_id=${encodeURIComponent(String(userId))}`
        )
      );
      return body.merchant_id ?? null;
    } catch (e) {
      if (e instanceof PayPalError && e.status === 404) {
        return null;
      }
      throw e;
    }
  }
}
