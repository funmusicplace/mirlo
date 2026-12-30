import prisma from "@mirlo/prisma";
import { PaymentProcessorName } from "@mirlo/prisma/client";
import { NextFunction, Request, Response } from "express";
import { uniqBy } from "lodash";

import {
  profileEditableByUser,
  userAuthenticatedWithScope,
  userOrAppLoggedInWithoutRedirect,
} from "../../../auth/passport";
import { subscribeUserToProfile } from "../../../utils/artist";
import { calculateCatalogueFloorPrice } from "../../../utils/catalogue";
import { buildCheckoutRedirectUrl, originOf } from "../../../utils/clientUrl";
import { AppError } from "../../../utils/error";
import { getClient } from "../../../utils/getClient";
import {
  handleTrackGroupPurchase,
  handleTrackPurchase,
} from "../../../utils/handleFinishedTransactions";
import {
  calculateMerchShippingCost,
  checkMerchStock,
  type MerchWithOptionsAndShipping,
  resolveMerchOptionIds,
} from "../../../utils/merch";
import { createCheckout, findCheckout } from "../../../utils/payments/checkout";
import {
  payeeAccount,
  PayeeAccount,
  PaymentPurpose,
} from "../../../utils/payments/payee";
import {
  payeeInclude,
  paymentAccountsSelect,
  WithPaymentAccounts,
} from "../../../utils/payments/paymentAccount";
import {
  getPaymentCapability,
  type DeferredQuote,
  type ShippingAddress,
} from "../../../utils/payments/PaymentProcessor";
import { initiateFundraiserPledge } from "../../../utils/payments/pledge";
import {
  initiatePayment,
  resolveProfilePaymentContext,
  type ResolvedItem,
} from "../../../utils/payments/purchase";
import {
  initiateOnlineSubscription,
  initiateSubscription,
} from "../../../utils/payments/subscription";
import {
  assertProfileHasCapability,
  ProfileCapability,
} from "../../../utils/profileCapabilities";
import {
  calculateDiscountedPrice,
  determinePrice,
} from "../../../utils/purchasing";
import { whereForPurchasableTrackGroup } from "../../../utils/trackGroup";
import { findUserDiscountPercentsForProfile } from "../../../utils/user";

type PurchaseItem =
  | { type: "trackGroup"; id: number; price?: string; message?: string }
  | { type: "track"; id: number; price?: string; message?: string }
  | {
      type: "merch";
      id: string;
      quantity?: number;
      price?: string;
      merchOptionIds?: string[];
      shippingDestinationId?: string;
      message?: string;
    }
  | { type: "tip"; amount: number; message?: string }
  | { type: "catalogue"; price?: string; message?: string }
  | {
      type: "subscription";
      tierId: number;
      amount?: number;
      userName?: string;
    }
  | {
      type: "fundraiserPledge";
      fundraiserId: number;
      price?: string;
      message?: string;
    };

const PURCHASE_ITEM_CAPABILITIES: Record<
  PurchaseItem["type"],
  ProfileCapability
> = {
  trackGroup: "releases",
  track: "releases",
  catalogue: "releases",
  merch: "merch",
  tip: "tips",
  subscription: "support",
  fundraiserPledge: "fundraisers",
};

const assertProfileSellsItems = async (
  profileId: number,
  items: PurchaseItem[]
) => {
  const profile = await prisma.profile.findFirst({
    where: { id: profileId },
    select: { type: true },
  });
  if (!profile) {
    return;
  }
  for (const item of items) {
    const capability = PURCHASE_ITEM_CAPABILITIES[item.type];
    if (capability) {
      assertProfileHasCapability(profile.type, capability);
    }
  }
};

type PostBody = {
  readerId?: string;
  pointOfSale?: boolean;
  artistId: number;
  items: PurchaseItem[];
  email?: string;
  hosted?: boolean;
  successUrl?: string;
  deferred?: boolean;
  checkoutId?: string;
  shippingAddress?: ShippingAddress;
  amount?: number;
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const POINT_OF_SALE_NEEDS_EMAIL =
  "A download or subscription sold at the point of sale needs the buyer's email";

type DigitalReleaseProfile = Parameters<typeof subscribeUserToProfile>[0] & {
  user: NonNullable<WithPaymentAccounts>;
  paymentToUser?: WithPaymentAccounts;
  urlSlug: string | null;
};

export const resolveDigitalPurchaseItem = async <
  T extends "trackGroup" | "track",
>({
  type,
  id,
  buyer,
  price,
  message,
  minPrice,
  platformPercent,
  profile,
  paymentToUser,
  releaseUrlSlug,
  releaseId,
  quoteOnly,
  handleFreePurchase,
  purpose = "oneOff",
}: {
  type: T;
  id: number;
  buyer?: Express.User;
  price?: string;
  message?: string;
  minPrice: number | null;
  platformPercent?: number | null;
  profile: DigitalReleaseProfile;
  paymentToUser?: WithPaymentAccounts;
  releaseUrlSlug: string | null;
  releaseId: number;
  quoteOnly?: boolean;
  handleFreePurchase?: () => Promise<unknown>;
  purpose?: PaymentPurpose;
}): Promise<
  | { kind: "free"; redirectUrl: string }
  | { kind: "paid"; account: PayeeAccount | null; item: ResolvedItem }
> => {
  const account = payeeAccount(
    { profile, releasePaymentToUser: paymentToUser },
    purpose
  );

  const { isPriceZero, priceNumber } = determinePrice(price, minPrice);
  const isFreeClaim = isPriceZero && !!handleFreePurchase;

  if (buyer && !quoteOnly) {
    await subscribeUserToProfile(
      profile,
      buyer,
      undefined,
      isFreeClaim ? { receiveEmail: false } : {}
    );
  }

  let discountPercent = 0;
  if (buyer) {
    const discounts = await findUserDiscountPercentsForProfile(
      buyer.id,
      profile.id
    );
    discountPercent = discounts.reduce(
      (max, d) => Math.max(max, d.digitalDiscountPercent ?? 0),
      0
    );
  }

  if (isPriceZero && buyer && handleFreePurchase && !quoteOnly) {
    await handleFreePurchase();
    return {
      kind: "free",
      redirectUrl: `/${profile.urlSlug ?? profile.id}/release/${
        releaseUrlSlug ?? releaseId
      }/download?email=${encodeURIComponent(buyer.email)}`,
    };
  }

  const { discountedPriceNumber: discountedAmount } = calculateDiscountedPrice(
    priceNumber,
    discountPercent
  );

  return {
    kind: "paid",
    account,
    item: {
      type,
      id: String(id),
      quantity: 1,
      amount: discountedAmount,
      message,
      platformPercent,
    },
  };
};

export const resolveMerchPurchaseItem = (
  merch: MerchWithOptionsAndShipping,
  item: Extract<PurchaseItem, { type: "merch" }>,
  discountPercent = 0,
  skipShipping = false
): {
  item: ResolvedItem;
  requiresShipping: boolean;
  allowedCountries: string[];
} => {
  const qty = item.quantity ?? 1;
  if (qty < 1) {
    throw new AppError({
      httpCode: 400,
      description: "quantity must be at least 1",
    });
  }

  const { options, additionalPricePerUnit } = resolveMerchOptionIds(
    merch,
    item.merchOptionIds
  );
  checkMerchStock(merch, options, qty);

  const { priceNumber } = determinePrice(item.price, merch.minPrice);

  const requiresShipping =
    !skipShipping && merch.shippingDestinations.length > 0;
  let shippingCostCents = 0;
  let allowedCountries: string[] = [];
  if (requiresShipping) {
    if (!item.shippingDestinationId) {
      throw new AppError({
        httpCode: 400,
        description: "shippingDestinationId is required for this merch item",
      });
    }
    ({ costCents: shippingCostCents, allowedCountries } =
      calculateMerchShippingCost(
        merch.shippingDestinations,
        item.shippingDestinationId,
        qty
      ));
  }

  return {
    item: {
      type: "merch",
      id: merch.id,
      quantity: qty,
      amount:
        calculateDiscountedPrice(
          (priceNumber + additionalPricePerUnit) * qty,
          discountPercent
        ).discountedPriceNumber + shippingCostCents,
      message: item.message,
      optionIds: options.map((o) => o.id),
      shippingDestinationId: requiresShipping
        ? item.shippingDestinationId
        : undefined,
      shippingAmount: shippingCostCents,
      platformPercent: merch.platformPercent,
    },
    requiresShipping,
    allowedCountries,
  };
};

const assertAllowedSuccessUrl = (
  successUrl: string,
  mirloApplicationUrl: string,
  client?: { applicationUrl: string; allowedCorsOrigins: string[] }
) => {
  const target = originOf(successUrl);
  if (!target || !/^https?:\/\//i.test(target)) {
    throw new AppError({ httpCode: 400, description: "Invalid successUrl" });
  }

  const allowed = new Set(
    [
      mirloApplicationUrl,
      client?.applicationUrl,
      ...(client?.allowedCorsOrigins ?? []),
    ]
      .map((v) => v && originOf(v))
      .filter((v): v is string => Boolean(v))
  );

  if (!allowed.has(target)) {
    throw new AppError({
      httpCode: 400,
      description: "successUrl origin is not allowed for this client",
    });
  }
};

export const resolveBuyer = ({
  buyer,
  email,
}: {
  buyer?: Express.User;
  email?: string;
}): { userEmail: string; userId?: string } => ({
  userEmail: buyer?.email ?? email ?? "",
  userId: buyer ? String(buyer.id) : undefined,
});

export const cancelPreviousAttempt = async (checkout: {
  stripeId: string | null;
  stripeAccountId: string | null;
}): Promise<{ alreadyPaid: boolean }> => {
  if (!checkout.stripeId || !checkout.stripeAccountId) {
    return { alreadyPaid: false };
  }
  const processor = getPaymentCapability(
    PaymentProcessorName.STRIPE,
    "checkout"
  );
  const intent = { id: checkout.stripeId, accountId: checkout.stripeAccountId };

  const { status } = await processor.getStatus(intent);
  if (status === "succeeded" || status === "processing") {
    return { alreadyPaid: true };
  }
  if (status !== "canceled") {
    await processor.cancel(intent);
  }
  return { alreadyPaid: false };
};

const isReaderSale = (req: Request) =>
  !!req.body?.readerId && !req.body?.checkoutId;

const posAuthenticated = userAuthenticatedWithScope("pos");

export default function () {
  const operations = {
    POST: [
      (req: Request, res: Response, next: NextFunction) =>
        (isReaderSale(req)
          ? posAuthenticated
          : userOrAppLoggedInWithoutRedirect)(req, res, next),
      POST,
    ],
  };

  async function POST(req: Request, res: Response, next: NextFunction) {
    const body = req.body as PostBody;
    const loggedInUser = req.user;

    try {
      // A checkout opened earlier holds the cart; the browser can only add
      // the buyer's email and address.
      const checkout = body.checkoutId
        ? await findCheckout(body.checkoutId)
        : undefined;

      // Its link was opened again after the buyer paid.
      if (checkout?.completedAt) {
        return res.status(200).json({
          success: true,
          successUrl: checkout.successUrl ?? undefined,
        });
      }

      const readerId = checkout ? undefined : body.readerId;
      const pointOfSale = !checkout && (!!readerId || !!body.pointOfSale);
      const hosted = checkout ? false : body.hosted;
      const profileId = checkout ? checkout.profileId : body.artistId;
      const items = (checkout ? checkout.items : body.items) as PurchaseItem[];
      const email = checkout?.email ?? body.email;
      const successUrl = checkout
        ? (checkout.successUrl ?? undefined)
        : body.successUrl;
      const clientId = checkout
        ? (checkout.clientId ?? undefined)
        : req.client?.id;
      const deferred = !!body.deferred || !!hosted;
      const { shippingAddress } = body;
      const quoteOnly = !!checkout && deferred;
      const canBeFree = items?.length === 1;

      if (!profileId || !items?.length) {
        throw new AppError({
          httpCode: 400,
          description: "artistId and items are required",
        });
      }

      await assertProfileSellsItems(Number(profileId), items);

      if (pointOfSale) {
        if (!loggedInUser) {
          throw new AppError({
            httpCode: 401,
            description: "Selling at the point of sale requires authentication",
          });
        }
        await profileEditableByUser(profileId, loggedInUser);
      }

      if (pointOfSale && !readerId && deferred) {
        throw new AppError({
          httpCode: 400,
          description: "A point-of-sale sale can't open a checkout",
        });
      }

      const buyer = pointOfSale ? undefined : loggedInUser;

      if (email && !buyer && !EMAIL_REGEX.test(email)) {
        throw new AppError({
          httpCode: 400,
          description: "email is not a valid email address",
        });
      }

      if (
        checkout &&
        !deferred &&
        (await cancelPreviousAttempt(checkout)).alreadyPaid
      ) {
        return res.status(200).json({ success: true });
      }

      const mirloClient = successUrl || hosted ? await getClient() : null;

      // A checkout's successUrl was checked when it was opened.
      if (successUrl && mirloClient && !checkout) {
        assertAllowedSuccessUrl(
          successUrl,
          mirloClient.applicationUrl,
          req.client ?? undefined
        );
      }

      const respondDeferred = async (quote: DeferredQuote) => {
        const checkoutId =
          checkout?.id ??
          (
            await createCheckout({
              profileId,
              items,
              email,
              successUrl,
              clientId,
            })
          ).id;

        if (hosted && mirloClient) {
          const redirectUrl = buildCheckoutRedirectUrl(
            mirloClient.applicationUrl,
            "checkout",
            new URLSearchParams({ checkoutId })
          );
          return res.status(200).json({ redirectUrl });
        }

        const profile = await prisma.profile.findFirst({
          where: { id: profileId },
          select: { name: true },
        });
        return res.status(200).json({
          deferred: {
            ...quote,
            checkoutId,
            buyerEmailKnown: !!(buyer || email),
            artistName: profile?.name ?? null,
            successUrl: successUrl ?? null,
          },
        });
      };

      // So a retry can cancel this intent, or see that it was paid.
      const recordIntent = async (
        intent: {
          stripeId: string;
          stripeAccountId: string;
        },
        checkoutId = checkout?.id
      ) => {
        if (checkoutId) {
          await prisma.checkout.update({
            where: { id: checkoutId },
            data: intent,
          });
        }
      };

      const hasSubscription = items.some((i) => i.type === "subscription");
      if (hasSubscription && items.length > 1) {
        throw new AppError({
          httpCode: 400,
          description: "Subscription must be the only item in the cart",
        });
      }

      if (
        pointOfSale &&
        !email &&
        items.some((i) =>
          ["trackGroup", "track", "catalogue", "subscription"].includes(i.type)
        )
      ) {
        throw new AppError({
          httpCode: 400,
          description: POINT_OF_SALE_NEEDS_EMAIL,
        });
      }

      if (hasSubscription) {
        const subItem = items[0] as Extract<
          PurchaseItem,
          { type: "subscription" }
        >;

        if (readerId) {
          const result = await initiateSubscription({
            readerId,
            profileId,
            tierId: subItem.tierId,
            amount: subItem.amount,
            userEmail: email ?? "",
          });

          return res.status(200).json(result);
        }

        const result = await initiateOnlineSubscription({
          profileId,
          tierId: subItem.tierId,
          amount: subItem.amount,
          userEmail: buyer?.email ?? email ?? "",
          userId: buyer?.id,
          userName: subItem.userName,
          deferred,
          shippingAddress,
          checkoutId: checkout?.id,
        });

        if ("deferred" in result) {
          return respondDeferred(result.deferred);
        }
        await recordIntent({
          stripeId: result.setupIntentId,
          stripeAccountId: result.stripeAccountId,
        });

        return res.status(200).json(result);
      }

      const hasFundraiserPledge = items.some(
        (i) => i.type === "fundraiserPledge"
      );
      if (hasFundraiserPledge && items.length > 1) {
        throw new AppError({
          httpCode: 400,
          description: "Fundraiser pledge must be the only item in the cart",
        });
      }

      if (hasFundraiserPledge) {
        if (pointOfSale) {
          throw new AppError({
            httpCode: 400,
            description:
              "Fundraiser pledges are not supported at the point of sale",
          });
        }

        const pledgeItem = items[0] as Extract<
          PurchaseItem,
          { type: "fundraiserPledge" }
        >;

        const result = await initiateFundraiserPledge({
          profileId,
          fundraiserId: pledgeItem.fundraiserId,
          price: pledgeItem.price,
          message: pledgeItem.message,
          userEmail: buyer?.email ?? email ?? "",
          userId: buyer?.id,
          deferred,
          checkoutId: checkout?.id,
        });

        if ("deferred" in result) {
          return respondDeferred(result.deferred);
        }
        await recordIntent({
          stripeId: result.setupIntentId,
          stripeAccountId: result.stripeAccountId,
        });

        return res.status(200).json(result);
      }

      const resolvedItems: ResolvedItem[] = [];
      // Every item's payee account. A PaymentIntent is a direct charge on one
      // connected account, so the cart can only pay one of them.
      const payeeAccounts: (PayeeAccount | null)[] = [];
      const purpose: PaymentPurpose = readerId ? "terminal" : "oneOff";
      let profilePayeeAccount: PayeeAccount | null | undefined;
      const resolveProfilePayeeAccount = async () => {
        if (profilePayeeAccount === undefined) {
          const profile = await prisma.profile.findFirst({
            where: { id: profileId },
            include: payeeInclude,
          });
          profilePayeeAccount = profile
            ? payeeAccount({ profile }, purpose)
            : null;
        }
        return profilePayeeAccount;
      };
      let requiresShipping = false;
      let allowedCountries: string[] | undefined;

      for (const item of items) {
        if (item.type === "trackGroup") {
          const tg = await prisma.trackGroup.findFirst({
            where: {
              ...whereForPurchasableTrackGroup(),
              id: item.id,
              profileId,
            },
            include: {
              paymentToUser: { select: paymentAccountsSelect },
              profile: {
                include: {
                  user: { include: paymentAccountsSelect },
                  paymentToUser: { include: paymentAccountsSelect },
                  subscriptionTiers: true,
                },
              },
            },
          });
          if (!tg) {
            throw new AppError({
              httpCode: 404,
              description: `TrackGroup ${item.id} not found`,
            });
          }

          const result = await resolveDigitalPurchaseItem({
            type: "trackGroup",
            id: tg.id,
            buyer,
            price: item.price,
            message: item.message,
            minPrice: tg.minPrice,
            platformPercent: tg.platformPercent,
            profile: tg.profile,
            paymentToUser: tg.paymentToUser,
            releaseUrlSlug: tg.urlSlug,
            releaseId: tg.id,
            quoteOnly,
            purpose,
            handleFreePurchase: canBeFree
              ? () => handleTrackGroupPurchase(buyer!.id, tg.id)
              : undefined,
          });

          if (result.kind === "free") {
            return res.status(200).json({ redirectUrl: result.redirectUrl });
          }
          payeeAccounts.push(result.account);
          resolvedItems.push(result.item);
        } else if (item.type === "track") {
          const track = await prisma.track.findFirst({
            where: {
              id: item.id,
              allowIndividualSale: true,
              trackGroup: { ...whereForPurchasableTrackGroup(), profileId },
            },
            include: {
              trackGroup: {
                include: {
                  profile: {
                    include: {
                      user: { include: paymentAccountsSelect },
                      paymentToUser: { include: paymentAccountsSelect },
                      subscriptionTiers: true,
                    },
                  },
                  paymentToUser: { select: paymentAccountsSelect },
                },
              },
            },
          });
          if (!track) {
            throw new AppError({
              httpCode: 404,
              description: `Track ${item.id} not found`,
            });
          }

          const result = await resolveDigitalPurchaseItem({
            type: "track",
            id: track.id,
            buyer,
            price: item.price,
            message: item.message,
            minPrice: track.minPrice,
            platformPercent: track.trackGroup.platformPercent,
            profile: track.trackGroup.profile,
            paymentToUser: track.trackGroup.paymentToUser,
            releaseUrlSlug: track.trackGroup.urlSlug,
            releaseId: track.trackGroup.id,
            quoteOnly,
            purpose,
            handleFreePurchase: canBeFree
              ? () => handleTrackPurchase(buyer!.id, track.id)
              : undefined,
          });

          if (result.kind === "free") {
            return res.status(200).json({ redirectUrl: result.redirectUrl });
          }
          payeeAccounts.push(result.account);
          resolvedItems.push(result.item);
        } else if (item.type === "merch") {
          const merch: MerchWithOptionsAndShipping | null =
            await prisma.merch.findFirst({
              where: {
                id: item.id,
                profileId,
                isPublic: true,
                deletedAt: null,
              },
              include: {
                optionTypes: { include: { options: true } },
                shippingDestinations: true,
              },
            });
          if (!merch) {
            throw new AppError({
              httpCode: 404,
              description: `Merch ${item.id} not found`,
            });
          }

          if (pointOfSale && !email && merch.includePurchaseTrackGroupId) {
            throw new AppError({
              httpCode: 400,
              description: POINT_OF_SALE_NEEDS_EMAIL,
            });
          }

          const discounts = buyer
            ? await findUserDiscountPercentsForProfile(buyer.id, profileId)
            : [];
          const resolved = resolveMerchPurchaseItem(
            merch,
            item,
            Math.max(0, ...discounts.map((d) => d.merchDiscountPercent)),
            pointOfSale
          );
          payeeAccounts.push(await resolveProfilePayeeAccount());
          resolvedItems.push(resolved.item);
          requiresShipping = requiresShipping || resolved.requiresShipping;
          if (resolved.requiresShipping) {
            allowedCountries = resolved.allowedCountries;
          }
        } else if (item.type === "tip") {
          if (!item.amount || item.amount <= 0) {
            throw new AppError({
              httpCode: 400,
              description: "Tip amount must be greater than 0",
            });
          }
          payeeAccounts.push(await resolveProfilePayeeAccount());
          resolvedItems.push({
            type: "tip",
            quantity: 1,
            amount: item.amount,
            message: item.message,
          });
        } else if (item.type === "catalogue") {
          const profile = await prisma.profile.findFirst({
            where: { id: profileId },
            include: { user: true, subscriptionTiers: true },
          });
          if (!profile) {
            throw new AppError({
              httpCode: 404,
              description: `Artist ${profileId} not found`,
            });
          }

          if (!profile.purchaseEntireCatalogEnabled) {
            throw new AppError({
              httpCode: 400,
              description:
                "This artist isn't selling their catalogue as a bundle",
            });
          }

          if (buyer && !quoteOnly) {
            await subscribeUserToProfile(profile, buyer);
          }

          const floorPrice = await calculateCatalogueFloorPrice(profile);
          const { isPriceZero, priceNumber } = determinePrice(
            item.price,
            floorPrice
          );
          if (isPriceZero) {
            throw new AppError({
              httpCode: 400,
              description: "You can't purchase a catalogue for free",
            });
          }

          payeeAccounts.push(await resolveProfilePayeeAccount());
          resolvedItems.push({
            type: "catalogue",
            quantity: 1,
            amount: priceNumber,
            message: item.message,
          });
        }
      }

      const cartAccounts = uniqBy(payeeAccounts, (account) =>
        account ? `${account.processor}:${account.accountId}` : ""
      );
      if (cartAccounts.length > 1) {
        throw new AppError({
          httpCode: 400,
          description:
            "Items in one cart must all be paid to the same account; buy them separately",
        });
      }
      const [cartAccount] = cartAccounts;
      if (!cartAccount) {
        throw new AppError({
          httpCode: 400,
          description: "Artist is not set up with a payment processor",
        });
      }

      const totalAmount = resolvedItems.reduce((sum, i) => sum + i.amount, 0);
      if (totalAmount <= 0) {
        throw new AppError({
          httpCode: 400,
          description: "Total payment amount must be greater than 0",
        });
      }

      if (checkout && !deferred && body.amount && body.amount !== totalAmount) {
        throw new AppError({
          httpCode: 409,
          description:
            "The price changed since this checkout opened; reload to see the new price",
        });
      }

      if (deferred && !readerId) {
        const { currency } = await resolveProfilePaymentContext(
          profileId,
          "oneOff",
          cartAccount
        );
        return respondDeferred({
          mode: "payment",
          amount: totalAmount,
          currency,
          stripeAccountId: cartAccount.accountId,
          requiresShipping,
          allowedCountries,
        });
      }

      const checkoutId =
        checkout?.id ??
        (await createCheckout({ profileId, items, email, clientId })).id;

      const result = await initiatePayment({
        readerId,
        pointOfSale,
        profileId,
        items: resolvedItems,
        ...resolveBuyer({ buyer, email }),
        clientId,
        account: cartAccount,
        checkoutId,
      });

      await recordIntent(
        {
          stripeId: result.paymentIntentId,
          stripeAccountId: result.stripeAccountId,
        },
        checkoutId
      );

      if ("clientSecret" in result && requiresShipping) {
        return res
          .status(200)
          .json({ ...result, requiresShipping, allowedCountries });
      }

      res.status(200).json(result);
    } catch (e) {
      next(e);
    }
  }

  POST.apiDoc = {
    summary: "Initiate a purchase",
    description:
      "Unified purchase endpoint for all item types and channels. " +
      "A checkout makes two calls: one with `deferred: true` when it opens, " +
      "which saves the cart as a checkout and returns what Stripe Elements " +
      "needs, and `{ checkoutId, email?, shippingAddress? }` when the " +
      "buyer pays, which creates the intent. Pass `email` on that second " +
      "call when no one is logged in. Paying again replaces the intent; " +
      "`success: true` means the checkout is already paid. When a " +
      "subscriber checks out another tier, an active subscription is moved " +
      "to the new tier once they confirm; one that isn't active is replaced. " +
      "With `readerId` the purchase is sent to that card reader and the " +
      "response has `paymentIntentId` (or `setupIntentId` for a " +
      "subscription) and `stripeAccountId`, for polling or cancelling it " +
      "at `purchase/{id}`. Sending to a reader accepts an OAuth token with " +
      "the `pos` scope; everything else needs `api`.",
    parameters: [
      {
        in: "body",
        name: "body",
        required: true,
        schema: { $ref: "#/definitions/PurchaseRequest" },
      },
    ],
    responses: {
      200: {
        description: "Purchase initiated",
        schema: {
          type: "object",
          properties: {
            paymentIntentId: { type: "string" },
            setupIntentId: { type: "string" },
            clientSecret: { type: "string" },
            stripeAccountId: { type: "string" },
            redirectUrl: { type: "string" },
            success: { type: "boolean" },
            successUrl: {
              type: "string",
              description:
                "With `success`, where the checkout sends the buyer after payment.",
            },
            deferred: {
              type: "object",
              description:
                "Returned for `deferred: true`. Initialise Stripe Elements with " +
                "{ mode, amount, currency } on stripeAccountId's account.",
              properties: {
                mode: { type: "string", enum: ["payment", "setup"] },
                amount: {
                  type: "number",
                  description: "Smallest currency unit. Payment mode only.",
                },
                currency: { type: "string" },
                stripeAccountId: { type: "string" },
                requiresShipping: { type: "boolean" },
                allowedCountries: { type: "array", items: { type: "string" } },
                checkoutId: {
                  type: "string",
                  description: "The checkout to pay for.",
                },
                buyerEmailKnown: {
                  type: "boolean",
                  description:
                    "False when the checkout must collect the buyer's email.",
                },
                artistName: { type: "string" },
                successUrl: { type: "string" },
              },
            },
          },
        },
      },
      400: { description: "Missing or invalid parameters" },
      401: {
        description: "A readerId was supplied without an authenticated user",
      },
      404: { description: "Artist, item, or subscription tier not found" },
      default: {
        description: "An error occurred",
        schema: { additionalProperties: true },
      },
    },
  };

  return operations;
}
