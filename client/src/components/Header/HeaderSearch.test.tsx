import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, test, vi } from "vitest";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("queries/fetch/fetchWrapper", () => ({ get }));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { resolvedLanguage: "en" },
  }),
}));

vi.mock("focus-trap-react", () => ({
  default: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock("state/AuthContext", () => ({
  useAuthContext: () => ({ user: undefined }),
}));

import HeaderSearch from "./HeaderSearch";

const artist = { id: 3, name: "The Band", urlSlug: "the-band" };

const CurrentPath = () => {
  const location = useLocation();
  return (
    <p data-testid="path">
      {location.pathname}
      {location.search}
    </p>
  );
};

const renderSearch = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <HeaderSearch />
        <Routes>
          <Route path="*" element={<CurrentPath />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );

const search = async (text: string) => {
  await userEvent.click(screen.getByRole("button", { name: "searchMusic" }));
  await userEvent.type(screen.getByRole("searchbox"), text);
};

describe("HeaderSearch", () => {
  beforeEach(() => {
    get.mockImplementation((url: string) => {
      if (url.startsWith("v1/merch")) {
        return Promise.resolve({
          results: [
            { id: "m1", title: "Tide Tote", urlSlug: "tide-tote", artist },
          ],
        });
      }
      if (url.startsWith("v1/fundraisers")) {
        return Promise.resolve({
          results: [{ id: 4, name: "Tide on vinyl", urlSlug: "vinyl", artist }],
        });
      }
      return Promise.resolve({ results: [] });
    });
  });

  test("lists merch and fundraisers in separate sections", async () => {
    renderSearch();
    await search("tide");

    await screen.findByRole("option", { name: "The Band · Tide on vinyl" });
    const results = within(screen.getByRole("listbox"));
    expect(results.getByText("categoryMerch")).toBeInTheDocument();
    expect(results.getByText("categoryFundraisers")).toBeInTheDocument();
  });

  test("opens a merch result's page", async () => {
    renderSearch();
    await search("tide");

    await userEvent.click(
      await screen.findByRole("option", { name: "The Band · Tide Tote" })
    );

    expect(screen.getByTestId("path")).toHaveTextContent(
      "/the-band/merch/tide-tote"
    );
  });

  test("opens a fundraiser result's page", async () => {
    renderSearch();
    await search("tide");

    await userEvent.click(
      await screen.findByRole("option", { name: "The Band · Tide on vinyl" })
    );

    expect(screen.getByTestId("path")).toHaveTextContent(
      "/the-band/fundraiser/vinyl"
    );
  });

  test("filters artists by subscriptions and fundraisers", async () => {
    renderSearch();
    await search("tide");
    expect(screen.queryByText("profileWithSubscriptions")).toBeNull();

    await userEvent.click(screen.getByText("artists"));
    await userEvent.click(screen.getByText("profileWithSubscriptions"));
    await vi.waitFor(() =>
      expect(get).toHaveBeenCalledWith(
        expect.stringMatching(/^v1\/artists\?.*hasSubscriptions=true/),
        expect.anything()
      )
    );

    await userEvent.click(screen.getByText("profileHasFundraiser"));
    await vi.waitFor(() =>
      expect(get).toHaveBeenCalledWith(
        expect.stringMatching(/^v1\/artists\?.*hasFundraiser=true/),
        expect.anything()
      )
    );
  });

  test("takes its filters to the search page", async () => {
    renderSearch();
    await search("tide");
    await userEvent.click(screen.getByText("labels"));
    await userEvent.click(screen.getByText("profileHasFundraiser"));
    await userEvent.type(screen.getByRole("searchbox"), "{Enter}");

    expect(screen.getByTestId("path")).toHaveTextContent(
      "/search?search=tide&kind=label&profile=fundraiser"
    );
  });
});
