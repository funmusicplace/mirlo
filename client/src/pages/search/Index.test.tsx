import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, test, vi } from "vitest";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("queries/fetch/fetchWrapper", () => ({ get }));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

import Index from "./Index";

const artist = { id: 3, name: "The Band", urlSlug: "the-band" };

describe("search page", () => {
  test("shows merch and fundraisers matching the search", async () => {
    get.mockImplementation((url: string) => {
      if (url.startsWith("v1/merch?")) {
        return Promise.resolve({
          results: [
            {
              id: "m1",
              title: "Tour Shirt",
              urlSlug: "tour-shirt",
              quantityRemaining: 5,
              artist,
            },
          ],
        });
      }
      if (url.startsWith("v1/fundraisers?")) {
        return Promise.resolve({
          results: [
            { id: 9, name: "Album Fund", urlSlug: "album-fund", artist },
          ],
        });
      }
      return Promise.resolve({ results: [] });
    });

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/search?search=shirt"]}>
          <Index />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(
      await screen.findByRole("link", { name: "Album Fund" })
    ).toHaveAttribute("href", "/the-band/fundraiser/album-fund");
    expect(
      (await screen.findAllByRole("link", { name: /Tour Shirt/ })).at(-1)
    ).toHaveAttribute("href", "/the-band/merch/tour-shirt");
    expect(get).toHaveBeenCalledWith(
      expect.stringContaining("v1/merch?take=20&title=shirt"),
      expect.anything()
    );
    expect(get).toHaveBeenCalledWith(
      expect.stringContaining("v1/fundraisers?take=20&name=shirt"),
      expect.anything()
    );
  });

  describe("filters", () => {
    beforeEach(() => {
      get.mockReset();
      get.mockResolvedValue({ results: [] });
    });

    const renderAt = (url: string) =>
      render(
        <QueryClientProvider client={new QueryClient()}>
          <MemoryRouter initialEntries={[url]}>
            <Index />
          </MemoryRouter>
        </QueryClientProvider>
      );

    const urls = () => get.mock.calls.map(([url]) => url as string);

    test("only searches the chosen kind", async () => {
      renderAt("/search?search=tide&kind=merch");

      await screen.findByText("noMerchFound");
      expect(urls().every((url) => url.startsWith("v1/merch?"))).toBe(true);
      expect(screen.queryByText("profileWithSubscriptions")).toBeNull();
    });

    test("filters artists by subscriptions and fundraisers", async () => {
      renderAt("/search?search=tide&kind=artist&profile=subscriptions");

      await screen.findByText("noArtistsFound");
      expect(urls()).toEqual([
        expect.stringMatching(
          /^v1\/artists\?.*isLabel=false.*hasSubscriptions=true/
        ),
      ]);

      await userEvent.click(screen.getByText("profileHasFundraiser"));
      await vi.waitFor(() =>
        expect(urls().at(-1)).toMatch(/hasFundraiser=true/)
      );
      expect(urls().at(-1)).not.toMatch(/hasSubscriptions/);
    });

    test("switching kind to labels keeps the profile filter", async () => {
      renderAt("/search?search=tide&kind=artist&profile=fundraiser");

      await userEvent.click(screen.getByText("labels"));
      await vi.waitFor(() =>
        expect(urls().at(-1)).toMatch(/isLabel=true.*hasFundraiser=true/)
      );
    });
  });
});
