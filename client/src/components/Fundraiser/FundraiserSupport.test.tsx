import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, test, vi } from "vitest";

const { auth, stripeStatus } = vi.hoisted(() => ({
  auth: {
    user: undefined as unknown,
    refreshLoggedInUser: vi.fn(),
  },
  stripeStatus: { data: { chargesEnabled: true }, isPending: false },
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { amount?: string }) =>
      opts?.amount ? `${key} ${opts.amount}` : key,
  }),
}));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => stripeStatus }));
vi.mock("queries", () => ({
  queryUserStripeStatus: vi.fn(),
  useInvalidateFundraisers: () => vi.fn(),
}));
vi.mock("queries/instanceSettings", () => ({
  useDefaultCurrency: () => "eur",
}));
vi.mock("state/AuthContext", () => ({ useAuthContext: () => auth }));
vi.mock("components/Artist/ArtistButtons", () => ({
  ArtistButton: ({ children, onClick }: any) => (
    <button onClick={onClick}>{children}</button>
  ),
}));
vi.mock("components/common/Modal", () => ({
  default: ({ open, title, children }: any) =>
    open ? (
      <div role="dialog" aria-label={title}>
        {children}
      </div>
    ) : null,
}));
vi.mock("components/common/TipArtist", () => ({
  default: () => <button>tip</button>,
}));
vi.mock("components/TrackGroup/BackingThisProject", () => ({
  default: ({ amount, currency, fundraiser, platformPercent }: any) => (
    <div
      data-testid="backing"
      data-amount={amount}
      data-currency={currency}
      data-fundraiser-id={fundraiser.id}
      data-platform-percent={platformPercent}
    />
  ),
}));
vi.mock("./FundraiserPledgeForm", () => ({
  default: ({ platformPercent, returnUrl }: any) => (
    <div
      data-testid="pledge-form"
      data-platform-percent={platformPercent}
      data-return-url={returnUrl}
    />
  ),
}));

import FundraiserSupport from "./FundraiserSupport";

const FUNDRAISER = {
  id: 7,
  name: "A van",
  urlSlug: "a-van",
  goalAmount: 100000,
  amountRaised: 25000,
  isAllOrNothing: true,
  status: "ACTIVE",
  trackGroups: [],
  artist: {
    id: 3,
    urlSlug: "tidal-hours",
    userId: 9,
    defaultPlatformFee: 10,
    user: { currency: "usd" },
  },
} as unknown as PublicFundraiser;

const renderSupport = (
  fundraiser: PublicFundraiser = FUNDRAISER,
  url = "/tidal-hours/fundraiser/a-van"
) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <FundraiserSupport fundraiser={fundraiser} />
    </MemoryRouter>
  );

describe("FundraiserSupport", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.user = undefined;
    stripeStatus.data = { chargesEnabled: true };
  });

  test("opens the pledge form, with what's left to raise", async () => {
    renderSupport();
    expect(screen.queryByTestId("pledge-form")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "pledge" }));

    expect(screen.getByRole("dialog", { name: "A van" })).toBeInTheDocument();
    expect(screen.getByText("stillToGo $750.00")).toBeInTheDocument();
    const form = screen.getByTestId("pledge-form");
    expect(form).toHaveAttribute("data-platform-percent", "10");
    expect(form.getAttribute("data-return-url")).toMatch(
      /\/tidal-hours\/fundraiser\/a-van$/
    );
  });

  test("uses the linked release's platform cut over the artist's default", async () => {
    renderSupport({
      ...FUNDRAISER,
      trackGroups: [{ id: 4, title: "Tidal Hours", platformPercent: 5 }],
    } as PublicFundraiser);
    await userEvent.click(screen.getByRole("button", { name: "pledge" }));
    expect(screen.getByTestId("pledge-form")).toHaveAttribute(
      "data-platform-percent",
      "5"
    );
  });

  test("lets the supporter change their pledge instead of pledging again", () => {
    auth.user = { pledges: [{ fundraiserId: 7, amount: 4000 }] };
    renderSupport();
    const backing = screen.getByTestId("backing");
    expect(backing).toHaveAttribute("data-fundraiser-id", "7");
    expect(backing).toHaveAttribute("data-amount", "4000");
    expect(backing).toHaveAttribute("data-currency", "usd");
    expect(backing).toHaveAttribute("data-platform-percent", "10");
    expect(
      screen.queryByRole("button", { name: "pledge" })
    ).not.toBeInTheDocument();
  });

  test("uses the instance's currency when the artist hasn't set one", async () => {
    renderSupport({
      ...FUNDRAISER,
      artist: { ...FUNDRAISER.artist, user: { currency: null } },
    } as unknown as PublicFundraiser);
    await userEvent.click(screen.getByRole("button", { name: "pledge" }));

    expect(screen.getByText("stillToGo €750.00")).toBeInTheDocument();
  });

  test("thanks the supporter when Stripe sends them back", () => {
    renderSupport(
      FUNDRAISER,
      "/tidal-hours/fundraiser/a-van?setup_intent=seti_1&redirect_status=succeeded"
    );
    expect(screen.getByText("thanksForPledging")).toBeInTheDocument();
    expect(auth.refreshLoggedInUser).toHaveBeenCalled();
  });

  test("offers a tip for fundraisers that aren't all or nothing", () => {
    renderSupport({ ...FUNDRAISER, isAllOrNothing: false });
    expect(screen.getByRole("button", { name: "tip" })).toBeInTheDocument();
  });

  test("says when the fundraiser has ended or the artist can't take payments", () => {
    const { unmount } = renderSupport({ ...FUNDRAISER, status: "FAILED" });
    expect(screen.getByText("ended")).toBeInTheDocument();
    unmount();

    stripeStatus.data = { chargesEnabled: false };
    renderSupport();
    expect(screen.getByText("artistNotSetUp")).toBeInTheDocument();
  });
});
