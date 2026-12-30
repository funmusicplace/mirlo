import { render, screen } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

const state = vi.hoisted(() => ({
  user: undefined as unknown,
  paypal: null as unknown,
  status: undefined as unknown,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  Trans: ({ i18nKey }: { i18nKey: string }) => <>{i18nKey}</>,
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: state.status, isLoading: false }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("queries", () => ({ queryUserPaymentAccount: () => ({}) }));
vi.mock("queries/instanceSettings", () => ({
  useInstanceSettings: () => ({ paypal: state.paypal, name: "Mirlo" }),
}));
vi.mock("state/AuthContext", () => ({
  useAuthContext: () => ({ user: state.user }),
}));
vi.mock("services/api", () => ({
  default: { paymentProcessor: { paypalConnect: () => "/connect" } },
}));
vi.mock("components/common/PaymentAccountResetModal", () => ({
  default: ({ hasAccount }: { hasAccount: boolean }) =>
    hasAccount ? <button>disconnectPayPal</button> : null,
}));

import PayPalStatus from "./PayPalStatus";

const flagged = { id: 1, email: "a@b.c", featureFlags: ["paypal"] };

describe("PayPalStatus", () => {
  beforeEach(() => {
    state.user = flagged;
    state.paypal = { clientId: "id", attributionId: "BN", sandbox: true };
    state.status = null;
  });

  test("renders nothing without the paypal feature flag", () => {
    state.user = { id: 1, email: "a@b.c", featureFlags: [] };
    const { container } = render(<PayPalStatus />);
    expect(container).toBeEmptyDOMElement();
  });

  test("renders nothing when the instance hasn't enabled PayPal", () => {
    state.paypal = null;
    const { container } = render(<PayPalStatus />);
    expect(container).toBeEmptyDOMElement();
  });

  test("offers to connect when no account is connected", () => {
    render(<PayPalStatus />);
    expect(screen.getByText("connectPayPal")).toBeInTheDocument();
    expect(screen.queryByText("disconnectPayPal")).not.toBeInTheDocument();
  });

  test("shows PayPal's message for each failed check", () => {
    state.status = {
      accountId: "M1",
      canReceivePayments: false,
      problems: ["emailNotConfirmed", "permissionsMissing"],
    };
    render(<PayPalStatus />);
    expect(screen.getByText("paypalEmailNotConfirmed")).toBeInTheDocument();
    expect(screen.getByText("paypalPermissionsMissing")).toBeInTheDocument();
    expect(screen.getByText("connectPayPal")).toBeInTheDocument();
    expect(screen.getByText("disconnectPayPal")).toBeInTheDocument();
  });

  test("shows the account and granted permissions once ready", () => {
    state.status = {
      accountId: "M1",
      canReceivePayments: true,
      email: "seller@example.com",
      scopes: ["https://uri.paypal.com/services/payments/realtimepayment"],
      problems: [],
    };
    render(<PayPalStatus />);
    expect(screen.getByText("paypalConnected")).toBeInTheDocument();
    expect(screen.getByText("paypalPermissions")).toBeInTheDocument();
    expect(screen.queryByText("connectPayPal")).not.toBeInTheDocument();
  });
});
