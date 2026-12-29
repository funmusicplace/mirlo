import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as fetchWrapper from "queries/fetch/fetchWrapper";
import React from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, test, vi } from "vitest";

import ReleaseMerch from "./ReleaseMerch";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("state/SnackbarContext", () => ({
  useSnackbar: () => vi.fn(),
}));

vi.mock("queries/fetch/fetchWrapper", () => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
}));

const ARTIST = { id: 7, userId: 1 };
const TRACK_GROUP = { id: 3, title: "Tidal Hours" };

const renderSection = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/release"]}>
        <Routes>
          <Route
            path="/release"
            element={<ReleaseMerch artist={ARTIST} trackGroup={TRACK_GROUP} />}
          />
          <Route
            path="/manage/artists/:artistId/merch/:merchId"
            element={<p>editing merch</p>}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );

describe("ReleaseMerch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchWrapper.get).mockResolvedValue({
      results: [
        { id: "a", title: "Tote", includePurchaseTrackGroupId: 3 },
        { id: "b", title: "Mug", includePurchaseTrackGroupId: 9 },
        { id: "c", title: "Shirt", includePurchaseTrackGroupId: null },
      ],
    });
  });

  test("lists only merch that includes this release", async () => {
    renderSection();
    const link = await screen.findByRole("link", { name: "Tote" });
    expect(link).toHaveAttribute("href", "/manage/artists/7/merch/a");
    expect(screen.queryByText("Mug")).not.toBeInTheDocument();
    expect(screen.queryByText("Shirt")).not.toBeInTheDocument();
  });

  test("creates merch linked to this release and opens it", async () => {
    vi.mocked(fetchWrapper.post).mockResolvedValue({ result: { id: "new" } });
    renderSection();
    await userEvent.click(
      screen.getByRole("button", { name: "createReleaseMerch" })
    );
    expect(fetchWrapper.post).toHaveBeenCalledWith(
      "v1/manage/artists/7/merch",
      expect.objectContaining({
        title: "Tidal Hours",
        includePurchaseTrackGroupId: 3,
      })
    );
    expect(await screen.findByText("editing merch")).toBeInTheDocument();
  });

  test("attaches existing merch picked from the search", async () => {
    vi.mocked(fetchWrapper.put).mockResolvedValue({ result: {} });
    renderSection();
    await screen.findByRole("link", { name: "Tote" });
    await userEvent.type(screen.getByLabelText("addExistingMerch"), "Mu");
    expect(
      await screen.findByText("merchIncludesOtherRelease")
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Shirt/ })).toBeNull();
    await userEvent.click(await screen.findByRole("button", { name: /Mug/ }));
    expect(fetchWrapper.put).toHaveBeenCalledWith("v1/manage/merch/b", {
      includePurchaseTrackGroupId: 3,
    });
  });

  test("detaches linked merch", async () => {
    vi.mocked(fetchWrapper.put).mockResolvedValue({ result: {} });
    renderSection();
    await userEvent.click(
      await screen.findByRole("button", { name: "removeReleaseMerch" })
    );
    expect(fetchWrapper.put).toHaveBeenCalledWith("v1/manage/merch/a", {
      includePurchaseTrackGroupId: null,
    });
  });
});
