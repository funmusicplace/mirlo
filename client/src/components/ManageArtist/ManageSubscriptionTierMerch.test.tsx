import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as fetchWrapper from "queries/fetch/fetchWrapper";
import React from "react";
import api from "services/api";
import { beforeEach, describe, expect, test, vi } from "vitest";

import ManageSubscriptionTierMerch from "./ManageSubscriptionTierMerch";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("queries/fetch/fetchWrapper", () => ({ get: vi.fn() }));

vi.mock("services/api", () => ({
  default: { post: vi.fn(), delete: vi.fn() },
}));

vi.mock("services/useErrorHandler", () => ({ default: () => vi.fn() }));

const tier = (overrides: Partial<ArtistSubscriptionTier> = {}) =>
  ({
    id: 4,
    collectAddress: true,
    merch: [{ tierId: 4, merchId: "mug" }],
    ...overrides,
  }) as ArtistSubscriptionTier;

const renderPicker = (t = tier()) => {
  const reload = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ManageSubscriptionTierMerch tier={t} artistId={7} reload={reload} />
    </QueryClientProvider>
  );
  return reload;
};

const url = "manage/artists/7/subscriptionTiers/4/merch";

describe("ManageSubscriptionTierMerch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchWrapper.get).mockResolvedValue({
      results: [
        { id: "mug", title: "Mug", optionTypes: [] },
        { id: "tote", title: "Tote", optionTypes: [] },
        { id: "tee", title: "Tee", optionTypes: [{ id: "size" }] },
      ],
    });
  });

  test("adds an item to the tier", async () => {
    const reload = renderPicker();
    await userEvent.click(
      await screen.findByRole("checkbox", { name: /Tote/ })
    );
    expect(api.post).toHaveBeenCalledWith(url, { merchId: "tote" });
    expect(screen.getByRole("checkbox", { name: /Tote/ })).toBeChecked();
    expect(reload).toHaveBeenCalled();
  });

  test("removes an included item", async () => {
    renderPicker();
    const mug = await screen.findByRole("checkbox", { name: /Mug/ });
    expect(mug).toBeChecked();
    await userEvent.click(mug);
    expect(api.delete).toHaveBeenCalledWith(`${url}?merchId=mug`);
    expect(mug).not.toBeChecked();
  });

  test("doesn't offer merch with options", async () => {
    renderPicker();
    expect(await screen.findByRole("checkbox", { name: /Tee/ })).toBeDisabled();
  });

  test("asks for addresses to be collected first", () => {
    renderPicker(tier({ collectAddress: false }));
    expect(
      screen.getByText("subscriptionTierMerchNeedsAddress")
    ).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });
});
