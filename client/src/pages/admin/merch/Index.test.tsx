import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { MemoryRouter } from "react-router-dom";
import api from "services/api";
import { describe, expect, test, vi } from "vitest";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("services/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("services/api")>()),
  default: { getMany: vi.fn() },
}));

import Index from "./Index";

const merch = {
  id: "merch-1",
  title: "Tour Shirt",
  urlSlug: "tour-shirt",
  minPrice: 1500,
  currency: "usd",
  artist: { id: 7, name: "The Band", urlSlug: "the-band" },
};

describe("admin merch", () => {
  test("links each item to its public and manage pages", async () => {
    vi.mocked(api.getMany).mockResolvedValue({
      results: [merch],
      total: 1,
    } as never);
    render(
      <MemoryRouter initialEntries={["/admin/content/merch"]}>
        <Index />
      </MemoryRouter>
    );

    expect(
      await screen.findByRole("link", { name: "publicPage" })
    ).toHaveAttribute("href", "/the-band/merch/tour-shirt");
    expect(screen.getByRole("link", { name: "managePage" })).toHaveAttribute(
      "href",
      "/manage/artists/7/merch/merch-1"
    );
  });

  test("searches by title", async () => {
    vi.mocked(api.getMany).mockResolvedValue({ results: [] } as never);
    render(
      <MemoryRouter initialEntries={["/admin/content/merch"]}>
        <Index />
      </MemoryRouter>
    );

    await userEvent.type(
      screen.getByRole("textbox", { name: "title" }),
      "shirt"
    );
    await userEvent.click(screen.getByRole("button", { name: "Filter" }));

    await waitFor(() =>
      expect(vi.mocked(api.getMany).mock.calls.at(-1)?.[0]).toContain(
        "admin/merch?title=shirt"
      )
    );
  });
});
