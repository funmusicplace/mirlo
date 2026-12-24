import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import React from "react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, test, vi } from "vitest";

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
});
