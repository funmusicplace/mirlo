import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import React from "react";
import { describe, expect, it, vi } from "vitest";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("queries/fetch/fetchWrapper", () => ({ get }));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

import useMerchSearchSection from "./useMerchSearchSection";

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>
    {children}
  </QueryClientProvider>
);

describe("useMerchSearchSection", () => {
  it("lists matching merch and embeds the chosen item", async () => {
    get.mockResolvedValue({
      results: [
        { id: "m1", title: "Tour Shirt", artist: { name: "The Band" } },
      ],
    });
    const onSelect = vi.fn();

    const { result } = renderHook(
      () =>
        useMerchSearchSection({
          query: "shirt",
          kind: "all",
          searching: true,
          useBackendSearch: true,
          onSelect,
        }),
      { wrapper }
    );

    await waitFor(() => expect(result.current.sections).toHaveLength(1));
    expect(get).toHaveBeenCalledWith(
      "v1/merch?take=10&title=shirt",
      expect.anything()
    );
    const [item] = result.current.sections[0].items;
    expect(item.node).toBe("The Band · Tour Shirt");
    item.onSelect();
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({ id: "m1" })
    );
  });

  it("doesn't search when only tracks or releases are wanted", () => {
    get.mockClear();
    const { result } = renderHook(
      () =>
        useMerchSearchSection({
          query: "shirt",
          kind: "track",
          searching: true,
          useBackendSearch: true,
          onSelect: vi.fn(),
        }),
      { wrapper }
    );

    expect(get).not.toHaveBeenCalled();
    expect(result.current.sections).toEqual([]);
  });
});
