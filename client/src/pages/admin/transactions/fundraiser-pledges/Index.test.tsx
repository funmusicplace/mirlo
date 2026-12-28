import { render, screen } from "@testing-library/react";
import React from "react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, test, vi } from "vitest";

const { pledges } = vi.hoisted(() => ({
  pledges: { current: [] as unknown[] },
}));

vi.mock("components/Admin/AdminFilters", () => ({ default: () => null }));
vi.mock("queries/admin", () => ({
  useFundraiserPledgesQuery: () => ({
    data: { results: pledges.current, total: pledges.current.length },
    isLoading: false,
  }),
}));
vi.mock("queries/instanceSettings", () => ({
  useDefaultCurrency: () => "eur",
}));
vi.mock("utils/usePagination", () => ({
  default: () => ({ page: 0, PaginationComponent: () => null }),
}));

import Index from "./Index";

const makePledge = (currency: string | null, releaseCurrency?: string) => ({
  id: 1,
  amount: 2500,
  currency,
  createdAt: "2026-01-05T00:00:00.000Z",
  user: { name: "Fan" },
  fundraiser: {
    name: "A van",
    trackGroups: releaseCurrency
      ? [{ currency: releaseCurrency, artist: { name: "The Tidal Hours" } }]
      : [],
  },
});

const renderPledge = (pledge: unknown) => {
  pledges.current = [pledge];
  render(
    <MemoryRouter>
      <Index />
    </MemoryRouter>
  );
};

describe("admin fundraiser pledges", () => {
  beforeEach(() => {
    pledges.current = [];
  });

  test("shows the currency the pledge was made in", () => {
    renderPledge(makePledge("gbp", "sek"));
    expect(screen.getByText("£25.00")).toBeInTheDocument();
  });

  test("uses the release's currency for pledges without one", () => {
    renderPledge(makePledge(null, "gbp"));
    expect(screen.getByText("£25.00")).toBeInTheDocument();
  });

  test("falls back to the instance's currency", () => {
    renderPledge(makePledge(null));
    expect(screen.getByText("€25.00")).toBeInTheDocument();
  });
});
