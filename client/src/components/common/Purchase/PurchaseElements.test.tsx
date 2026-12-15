import type { StripeElementsOptions } from "@stripe/stripe-js";
import { render } from "@testing-library/react";
import type React from "react";
import { afterEach, describe, expect, test, vi } from "vitest";

const elementsOptions = vi.fn();
vi.mock("@stripe/react-stripe-js", () => ({
  Elements: ({
    options,
    children,
  }: {
    options: StripeElementsOptions;
    children: React.ReactNode;
  }) => {
    elementsOptions(options);
    return <>{children}</>;
  },
}));

vi.mock("@stripe/stripe-js", () => ({
  loadStripe: () => Promise.resolve({}),
}));

vi.mock("queries/instanceSettings", () => ({
  useStripePublishableKey: () => "pk_test",
}));

vi.mock("./PurchasePaymentForm", () => ({ default: () => null }));

import PurchaseElements from "./PurchaseElements";
import type { Checkout } from "./usePurchase";

const checkout: Checkout = {
  kind: "intent",
  clientSecret: "pi_secret",
  stripeAccountId: "acct_1",
};

describe("PurchaseElements", () => {
  afterEach(() => {
    elementsOptions.mockClear();
    vi.restoreAllMocks();
  });

  test("passes the surrounding theme colours to Stripe", () => {
    const colors: Record<string, string> = {
      "--mi-background-color": "#111111",
      "--mi-text-color": " #f5f0f0",
      "--mi-button-color": "#be3455",
    };
    vi.spyOn(window, "getComputedStyle").mockReturnValue({
      getPropertyValue: (name: string) => colors[name] ?? "",
    } as CSSStyleDeclaration);

    render(
      <PurchaseElements
        checkout={checkout}
        returnUrl="/done"
        buttonLabel="Pay"
      />
    );

    expect(elementsOptions).toHaveBeenCalled();
    expect(elementsOptions.mock.lastCall?.[0].appearance?.variables).toEqual({
      gridRowSpacing: "24px",
      colorBackground: "#111111",
      colorText: "#f5f0f0",
      colorPrimary: "#be3455",
    });
  });
});
