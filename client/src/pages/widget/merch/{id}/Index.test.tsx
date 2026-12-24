import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import React from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, test, vi } from "vitest";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("queries/fetch/fetchWrapper", () => ({ get }));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("utils/widgetContext", () => ({ isEmbeddedInMirlo: () => true }));

import Index from "./Index";

const renderWidget = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter initialEntries={["/widget/merch/m1"]}>
        <Routes>
          <Route path="/widget/merch/:id" element={<Index />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );

describe("merch widget", () => {
  test("links out to the merch page in a new tab", async () => {
    get.mockResolvedValue({
      result: {
        id: "m1",
        title: "Tour Shirt",
        urlSlug: "tour-shirt",
        minPrice: 1500,
        currency: "usd",
        artist: { id: 3, name: "The Band", urlSlug: "the-band" },
      },
    });

    renderWidget();

    const link = await screen.findByRole("link", { name: "viewMerch" });
    expect(link).toHaveAttribute("href", "/the-band/merch/tour-shirt");
    expect(link).toHaveAttribute("target", "_blank");
    expect(get).toHaveBeenCalledWith(
      "v1/merch/m1?artistId=",
      expect.anything()
    );
  });

  test("says so when the merch can't be loaded", async () => {
    get.mockRejectedValue(new Error("not found"));

    renderWidget();

    expect(await screen.findByText("merchDoesntExist")).toBeInTheDocument();
  });
});
