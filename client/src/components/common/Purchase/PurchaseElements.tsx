import { Elements } from "@stripe/react-stripe-js";
import {
  Appearance,
  loadStripe,
  StripeElementsOptions,
} from "@stripe/stripe-js";
import { pickBy } from "lodash";
import { useStripePublishableKey } from "queries/instanceSettings";
import React from "react";

import PurchasePaymentForm from "./PurchasePaymentForm";
import type { Checkout } from "./usePurchase";

const checkoutOptions = (checkout: Checkout): StripeElementsOptions => {
  if (checkout.kind === "intent") {
    return { clientSecret: checkout.clientSecret };
  }
  const { quote } = checkout;
  if (quote.mode === "setup") {
    return { mode: "setup", currency: quote.currency };
  }
  return {
    mode: "payment",
    amount: quote.amount ?? 0,
    currency: quote.currency,
  };
};

const PurchaseElements: React.FC<{
  checkout: Checkout;
  returnUrl: string;
  buttonLabel: string;
  onSuccess?: (buyerEmail?: string) => void;
}> = ({ checkout, returnUrl, buttonLabel, onSuccess }) => {
  const stripeAccountId =
    checkout.kind === "deferred"
      ? checkout.quote.stripeAccountId
      : checkout.stripeAccountId;
  const stripeKey = useStripePublishableKey();
  const containerRef = React.useRef<HTMLDivElement>(null);
  const [appearance, setAppearance] = React.useState<Appearance>();

  React.useLayoutEffect(() => {
    if (!containerRef.current) return;
    const style = getComputedStyle(containerRef.current);
    const cssVar = (name: string) => style.getPropertyValue(name).trim();
    setAppearance({
      variables: {
        gridRowSpacing: "24px",
        ...pickBy({
          colorBackground: cssVar("--mi-background-color"),
          colorText: cssVar("--mi-text-color"),
          colorPrimary: cssVar("--mi-button-color"),
        }),
      },
    });
  }, []);

  const stripePromise = React.useMemo(
    () =>
      stripeAccountId && stripeKey
        ? loadStripe(stripeKey, { stripeAccount: stripeAccountId })
        : null,
    [stripeAccountId, stripeKey]
  );

  // <Elements> compares options deeply, so this needn't be memoized.
  const options: StripeElementsOptions = {
    loader: "never",
    appearance,
    ...checkoutOptions(checkout),
  };

  return (
    <div ref={containerRef}>
      {stripePromise && appearance && (
        <Elements stripe={stripePromise} options={options}>
          <PurchasePaymentForm
            checkout={checkout}
            returnUrl={returnUrl}
            onSuccess={onSuccess}
            buttonLabel={buttonLabel}
          />
        </Elements>
      )}
    </div>
  );
};

export default PurchaseElements;
