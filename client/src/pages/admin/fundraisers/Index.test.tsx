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

const fundraiser = {
  id: 31,
  name: "Vinyl pressing",
  urlSlug: "vinyl-pressing",
  goalAmount: 400000,
  status: "ACTIVE",
  artist: { id: 7, name: "The Band", urlSlug: "the-band" },
};

describe("admin fundraisers", () => {
  test("links each fundraiser to its public and manage pages", async () => {
    vi.mocked(api.getMany).mockResolvedValue({
      results: [fundraiser],
      total: 1,
    } as never);
    render(
      <MemoryRouter initialEntries={["/admin/content/fundraisers"]}>
        <Index />
      </MemoryRouter>
    );

    expect(
      await screen.findByRole("link", { name: "publicPage" })
    ).toHaveAttribute("href", "/the-band/fundraiser/vinyl-pressing");
    expect(screen.getByRole("link", { name: "managePage" })).toHaveAttribute(
      "href",
      "/manage/artists/7/fundraisers/31"
    );
  });

  test("searches by name", async () => {
    vi.mocked(api.getMany).mockResolvedValue({ results: [] } as never);
    render(
      <MemoryRouter initialEntries={["/admin/content/fundraisers"]}>
        <Index />
      </MemoryRouter>
    );

    await userEvent.type(
      screen.getByRole("textbox", { name: "name" }),
      "vinyl"
    );
    await userEvent.click(screen.getByRole("button", { name: "Filter" }));

    await waitFor(() =>
      expect(vi.mocked(api.getMany).mock.calls.at(-1)?.[0]).toContain(
        "admin/fundraisers?name=vinyl"
      )
    );
  });
});
