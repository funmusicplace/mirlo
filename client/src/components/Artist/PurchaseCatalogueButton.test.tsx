import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { MemoryRouter } from "react-router-dom";
import { mockJsonFetch } from "test-utils/mockFetch";
import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { amount?: string }) =>
      opts?.amount ? `${key}:${opts.amount}` : key,
    i18n: { language: "en" },
  }),
}));

const authState: { user: any } = { user: null };
vi.mock("queries/instanceSettings", () => ({
  useDefaultCurrency: () => "eur",
}));
vi.mock("state/AuthContext", () => ({
  useAuthContext: () => ({ user: authState.user }),
}));

const startPurchase = vi.fn();
const purchaseState: {
  checkout: null | { clientSecret: string; stripeAccountId: string };
} = { checkout: null };
vi.mock("components/common/Purchase/usePurchase", () => ({
  usePurchase: () => ({
    checkout: purchaseState.checkout,
    isLoading: false,
    startPurchase,
    reset: vi.fn(),
  }),
}));

vi.mock("components/common/Purchase/PurchaseModal", () => ({
  default: (props: any) =>
    props.checkout ? <div data-testid="purchase-modal" /> : null,
}));

import PurchaseCatalogueButton from "./PurchaseCatalogueButton";

function makeArtist(overrides: Partial<{ user: { currency?: string } }> = {}) {
  return {
    id: 1,
    userId: 7,
    urlSlug: "test-artist",
    user: { currency: "usd" },
    ...overrides,
  } as Artist;
}

function mockCataloguePriceFetch(
  price: number | null,
  { releaseCount = 3, chargesEnabled = true } = {}
) {
  mockJsonFetch([
    {
      matcher: "/purchaseCatalogue",
      body: { result: { price, releaseCount } },
    },
    {
      matcher: "/stripe/checkAccountStatus",
      body: { result: { chargesEnabled } },
    },
  ]);
}

function createWrapper(queryClient: QueryClient) {
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{children}</MemoryRouter>
    </QueryClientProvider>
  );
}

function renderButton(artist = makeArtist()) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const result = render(<PurchaseCatalogueButton artist={artist} />, {
    wrapper: createWrapper(queryClient),
  });
  return { ...result, queryClient };
}

async function waitForQueriesToSettle(queryClient: QueryClient) {
  await waitFor(() => {
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(queryClient.isFetching()).toBe(0);
  });
}

describe("PurchaseCatalogueButton", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.user = null;
    purchaseState.checkout = null;
  });

  test("renders nothing when there is no floor price", async () => {
    mockCataloguePriceFetch(null);
    const { container } = renderButton();
    await waitFor(() => {
      expect(container).toBeEmptyDOMElement();
    });
  });

  test("renders nothing when the catalogue holds a single release", async () => {
    mockCataloguePriceFetch(1500, { releaseCount: 1 });
    const { container, queryClient } = renderButton();
    await waitForQueriesToSettle(queryClient);
    expect(container).toBeEmptyDOMElement();
  });

  test("renders nothing when the artist can't receive payments", async () => {
    mockCataloguePriceFetch(1500, { chargesEnabled: false });
    const { container, queryClient } = renderButton();
    await waitForQueriesToSettle(queryClient);
    expect(container).toBeEmptyDOMElement();
  });

  test("purchases at the floor price for a logged-in buyer", async () => {
    authState.user = { id: 5, email: "buyer@example.com" };
    mockCataloguePriceFetch(1500);
    renderButton();

    await userEvent.click(
      await screen.findByRole("button", { name: /buyFullCatalogueLabel:/ })
    );

    await waitFor(() => expect(startPurchase).toHaveBeenCalled());
    expect(startPurchase).toHaveBeenCalledWith({
      artistId: 1,
      items: [{ type: "catalogue", price: "1500" }],
      email: undefined,
    });
  });

  test("a logged-out buyer takes the same one-click path, with no email asked for here", async () => {
    mockCataloguePriceFetch(1500);
    renderButton();

    await userEvent.click(
      await screen.findByRole("button", { name: /buyFullCatalogueLabel:/ })
    );

    await waitFor(() => expect(startPurchase).toHaveBeenCalled());
    expect(startPurchase).toHaveBeenCalledWith({
      artistId: 1,
      items: [{ type: "catalogue", price: "1500" }],
    });
    expect(screen.queryByLabelText("email")).not.toBeInTheDocument();
  });

  test("renders the PurchaseModal once usePurchase reports a checkout in progress", async () => {
    mockCataloguePriceFetch(1500);
    purchaseState.checkout = {
      clientSecret: "pi_secret",
      stripeAccountId: "acct_1",
    };
    renderButton();

    expect(await screen.findByTestId("purchase-modal")).toBeInTheDocument();
  });
});
