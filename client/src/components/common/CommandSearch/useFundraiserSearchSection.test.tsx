import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import React from "react";
import { describe, expect, it, vi } from "vitest";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("queries/fetch/fetchWrapper", () => ({ get }));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

import useFundraiserSearchSection from "./useFundraiserSearchSection";

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>
    {children}
  </QueryClientProvider>
);

const renderSection = (kind: string, onSelect = vi.fn()) =>
  renderHook(
    () =>
      useFundraiserSearchSection({
        query: "vinyl",
        kind,
        searching: true,
        useBackendSearch: true,
        onSelect,
      }),
    { wrapper }
  );

describe("useFundraiserSearchSection", () => {
  it("lists matching fundraisers and passes on the chosen one", async () => {
    get.mockResolvedValue({
      results: [
        { id: 4, name: "Press on vinyl", artist: { name: "The Band" } },
      ],
    });
    const onSelect = vi.fn();

    const { result } = renderSection("fundraiser", onSelect);

    await waitFor(() => expect(result.current.sections).toHaveLength(1));
    expect(get).toHaveBeenCalledWith(
      "v1/fundraisers?take=10&name=vinyl",
      expect.anything()
    );
    const [item] = result.current.sections[0].items;
    expect(item.node).toBe("The Band · Press on vinyl");
    item.onSelect();
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 4 }));
  });

  it("doesn't search when another kind is wanted", () => {
    get.mockClear();

    const { result } = renderSection("merch");

    expect(get).not.toHaveBeenCalled();
    expect(result.current.sections).toEqual([]);
  });
});
