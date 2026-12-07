import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, test, vi } from "vitest";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("queries/fetch/fetchWrapper", () => ({ get }));
vi.mock("./DirectExport", () => ({
  default: ({
    includeProfile,
    includePosts,
  }: {
    includeProfile: boolean;
    includePosts: boolean;
  }) => <p>{`direct ${includeProfile} ${includePosts}`}</p>,
}));
vi.mock("./CatalogExport", () => ({
  default: ({
    includeProfile,
    includePosts,
    onAsFaircampSiteChange,
  }: {
    includeProfile: boolean;
    includePosts: boolean;
    onAsFaircampSiteChange: (value: boolean) => void;
  }) => (
    <>
      <p>{`catalog ${includeProfile} ${includePosts}`}</p>
      <button type="button" onClick={() => onAsFaircampSiteChange(true)}>
        tick Faircamp
      </button>
    </>
  ),
}));

import ExportPanel from "./ExportPanel";

const renderPanel = (path = "/") =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <ExportPanel artistId={10} />
      </MemoryRouter>
    </QueryClientProvider>
  );

const archive = (contents: {
  includeProfile: boolean;
  includePosts: boolean;
}) => ({
  result: {
    state: "READY",
    format: "flac",
    asFaircampSite: false,
    linkPaymentsToInstance: false,
    archiveSize: null,
    archiveExpiresAt: null,
    releases: [],
    ...contents,
  },
});

describe("ExportPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("offers a direct download of the profile and posts by default", async () => {
    get.mockResolvedValue({ result: null });
    renderPanel();

    await waitFor(() => expect(get).toHaveBeenCalled());
    expect(screen.getByLabelText("profile")).toBeChecked();
    expect(screen.getByLabelText("posts")).toBeChecked();
    expect(screen.getByLabelText("music")).not.toBeChecked();
    expect(screen.getByText("direct true true")).toBeInTheDocument();
  });

  test("starts from what the prepared archive holds", async () => {
    get.mockResolvedValue(
      archive({ includeProfile: true, includePosts: false })
    );
    renderPanel();

    expect(await screen.findByText("catalog true false")).toBeInTheDocument();
    expect(screen.getByLabelText("music")).toBeChecked();
    expect(screen.getByLabelText("posts")).not.toBeChecked();
  });

  test("opens the music archive from the ready email link and keeps the profile in while Faircamp is ticked", async () => {
    get.mockResolvedValue({ result: null });
    renderPanel("/#catalog-export");
    const user = userEvent.setup();

    expect(await screen.findByText("catalog true true")).toBeInTheDocument();
    await user.click(screen.getByLabelText("profile"));
    expect(await screen.findByText("catalog false true")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "tick Faircamp" }));
    expect(screen.getByLabelText("profile")).toBeChecked();
    expect(screen.getByLabelText("profile")).toBeDisabled();
    expect(screen.getByText("catalog true true")).toBeInTheDocument();
  });
});
