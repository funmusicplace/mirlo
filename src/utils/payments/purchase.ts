import prisma from "@mirlo/prisma";
import { PaymentProcessorName } from "@mirlo/prisma/client";
import { uniq } from "lodash";

import { AppError } from "../error";
import { calculateAppFee } from "../processingPayments";
import { getCurrency } from "../stripe/currency";

import { saveResolvedItems } from "./checkout";
import { payeeAccount, PaymentPurpose } from "./payee";
import { paymentAccountsSelect } from "./paymentAccount";
import { getPaymentCapability, getPaymentProcessor } from "./PaymentProcessor";

export type ResolvedItem = {
  type: "trackGroup" | "track" | "merch" | "tip" | "catalogue";
  id?: string;
  quantity: number;
  amount: number;
  message?: string;
  optionIds?: string[];
  shippingDestinationId?: string;
  shippingAmount?: number;
  platformPercent?: number | null;
};

// Fetches the profile and resolves the connected Stripe account + currency used
// for all payment operations. Shared by initiatePayment and the subscription
// lifecycle functions in ./subscription.ts.
export const resolveProfilePaymentContext = async (
  profileId: number,
  purpose: PaymentPurpose,
  stripeAccountIdOverride?: string
) => {
  const profile = await prisma.profile.findFirst({
    where: { id: profileId, enabled: true },
    include: {
      user: { select: { ...paymentAccountsSelect, email: true } },
      paymentToUser: { select: paymentAccountsSelect },
    },
  });

  if (!profile) {
    throw new Error(`Artist ${profileId} not found`);
  }

  const account = stripeAccountIdOverride
    ? {
        processor: PaymentProcessorName.STRIPE,
        accountId: stripeAccountIdOverride,
      }
    : payeeAccount({ profile }, purpose);

  if (!account) {
    throw new AppError({
      httpCode: 400,
      description: "Artist is not set up with a payment processor",
    });
  }

  const currency = await getCurrency(profileId, account.accountId);

  return {
    profile,
    processor: account.processor,
    accountId: account.accountId,
    currency,
  };
};

// Initiates a payment against the profile's connected account.
export const initiatePayment = async ({
  readerId,
  pointOfSale,
  profileId,
  items,
  userEmail,
  userId,
  clientId,
  stripeAccountId: stripeAccountIdOverride,
  checkoutId,
}: {
  readerId?: string;
  pointOfSale?: boolean;
  profileId: number;
  items: ResolvedItem[];
  userEmail: string;
  userId?: string;
  clientId?: number;
  stripeAccountId?: string;
  checkoutId: string;
}): Promise<
  | { paymentIntentId: string; stripeAccountId: string }
  | {
      clientSecret: string | null;
      stripeAccountId: string;
      paymentIntentId: string;
    }
> => {
  const { profile, processor, accountId, currency } =
    await resolveProfilePaymentContext(
      profileId,
      readerId ? "terminal" : "oneOff",
      stripeAccountIdOverride
    );

  const totalAmount = items.reduce((sum, item) => sum + item.amount, 0);

  // Each item's own platformPercent (trackGroup/merch) takes precedence,
  // falling back to the profile's defaultPlatformFee, then the site default
  // (that last fallback happens inside calculateAppFee).
  let applicationFeeAmount = 0;
  for (const item of items) {
    applicationFeeAmount += await calculateAppFee(
      item.amount - (item.shippingAmount ?? 0),
      currency,
      item.platformPercent ?? profile.defaultPlatformFee
    );
  }

  const purchaseTypes = uniq(items.map((i) => i.type));
  const purchaseType = purchaseTypes.length === 1 ? purchaseTypes[0] : "merch";

  const metadata: Record<string, string> = {
    purchaseType,
    stripeAccountId: accountId,
    artistId: String(profileId),
    userEmail,
    ...(userId && { userId }),
    ...(clientId !== undefined && { clientId: String(clientId) }),
    ...(pointOfSale && { pointOfSale: "true" }),
    checkoutId,
  };

  await saveResolvedItems(checkoutId, items);

  if (readerId) {
    const { id } = await getPaymentCapability(
      processor,
      "terminal"
    ).createTerminalPayment({
      amount: totalAmount,
      currency,
      accountId,
      applicationFeeAmount,
      metadata,
      readerId,
    });
    return { paymentIntentId: id, stripeAccountId: accountId };
  }

  const { id, clientSecret } = await getPaymentProcessor(
    processor
  ).createOnlinePayment({
    amount: totalAmount,
    currency,
    accountId,
    applicationFeeAmount,
    metadata,
  });
  return {
    clientSecret,
    stripeAccountId: accountId,
    paymentIntentId: id,
  };
};
