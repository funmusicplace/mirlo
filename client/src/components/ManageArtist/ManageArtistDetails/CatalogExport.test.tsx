import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CatalogExportFormat } from "queries/catalogExport";
import React from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

const { get, post, downloadFile, fetchInstanceArtist, useInstanceSettings } =
  vi.hoisted(() => ({
    get: vi.fn(),
    post: vi.fn(),
    downloadFile: vi.fn(),
    fetchInstanceArtist: vi.fn(),
    useInstanceSettings: vi.fn(),
  }));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      values ? `${key} ${JSON.stringify(values)}` : key,
    i18n: { language: "en", resolvedLanguage: "en" },
  }),
  Trans: ({ i18nKey }: { i18nKey: string }) => i18nKey,
}));
vi.mock("queries/fetch/fetchWrapper", () => ({ get, post }));
vi.mock("queries/settings", () => ({
  queryInstanceArtist: () => ({
    queryKey: ["fetchInstanceArtist"],
    queryFn: fetchInstanceArtist,
  }),
}));
vi.mock("queries/instanceSettings", () => ({ useInstanceSettings }));
vi.mock("services/api", () => ({ default: { downloadFile } }));
vi.mock("services/useErrorHandler", () => ({ default: () => vi.fn() }));
vi.mock("components/Artist/ArtistButtons", () => ({
  ArtistButton: ({ children, onClick, type }: any) => (
    <button type={type} onClick={onClick}>
      {children}
    </button>
  ),
  ArtistButtonAnchor: ({ children, href, target }: any) => (
    <a href={href} target={target}>
      {children}
    </a>
  ),
}));

import CatalogExport from "./CatalogExport";

const exportWith = (
  state: string,
  statuses: string[],
  archiveSize: number | null = null
) => ({
  state,
  format: "flac",
  asFaircampSite: false,
  linkPaymentsToInstance: false,
  archiveSize,
  archiveExpiresAt: archiveSize ? "2026-11-30T10:00:00.000Z" : null,
  releases: statuses.map((status, index) => ({
    trackGroupId: index + 1,
    title: `Release ${index + 1}`,
    status,
    missingTrackCount: status === "READY" && index === 0 ? 2 : 0,
  })),
});

const WithFormat: React.FC<{ isLabelProfile?: boolean }> = ({
  isLabelProfile,
}) => {
  const [format, setFormat] = React.useState<CatalogExportFormat>("flac");
  return (
    <CatalogExport
      artistId={10}
      isLabelProfile={isLabelProfile}
      includeProfile
      includePosts
      format={format}
      onFormatChange={setFormat}
      onAsFaircampSiteChange={() => undefined}
    />
  );
};

const renderBlock = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <WithFormat />
    </QueryClientProvider>
  );

describe("CatalogExport", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchInstanceArtist.mockResolvedValue(null);
    useInstanceSettings.mockReturnValue({
      name: "Mirlo",
      supportMessage: null,
    });
  });

  test("shows only the prepare button before any export", async () => {
    get.mockResolvedValue({ result: null });
    renderBlock();

    expect(screen.getByRole("button", { name: "prepare" })).toBeInTheDocument();
    await waitFor(() => expect(get).toHaveBeenCalled());
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  test("shows the progress of each release while preparing", async () => {
    get.mockResolvedValue({
      result: exportWith("PREPARING", [
        "READY",
        "QUEUED",
        "NO_AUDIO",
        "FAILED",
      ]),
    });
    renderBlock();

    expect(
      await screen.findByText('readyCount {"ready":1,"count":3}')
    ).toBeInTheDocument();
    expect(
      screen.getByText('statusReadyMissing {"count":2}')
    ).toBeInTheDocument();
    expect(screen.getByText("statusQueued")).toBeInTheDocument();
    expect(screen.getByText("statusNoAudio")).toBeInTheDocument();
    expect(screen.queryByText("failedNotIncluded")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /downloadArchive/ })
    ).not.toBeInTheDocument();
  });

  test("offers the archive once it is built", async () => {
    get.mockResolvedValue({
      result: exportWith("READY", ["READY"], 3 * 1024 ** 3),
    });
    downloadFile.mockResolvedValue({ ok: true });
    renderBlock();

    await userEvent.click(
      await screen.findByRole("button", { name: /downloadArchive/ })
    );

    expect(downloadFile).toHaveBeenCalledWith(
      "manage/artists/10/catalogExport/download?format=flac",
      { fallbackName: "flac.zip" }
    );
    expect(screen.getByText(/^availability /)).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("archiveReady");
  });

  test("says when the archive has expired", async () => {
    get.mockResolvedValue({ result: exportWith("READY", ["READY"]) });
    renderBlock();

    expect(await screen.findByText("archiveExpired")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /downloadArchive/ })
    ).not.toBeInTheDocument();
  });

  test("warns when releases changed since the archive was built", async () => {
    get.mockResolvedValue({
      result: exportWith("READY", ["READY", "OUTDATED", "FAILED"], 1024),
    });
    renderBlock();

    expect(await screen.findByText("releasesChanged")).toBeInTheDocument();
    expect(screen.getByText("failedNotIncluded")).toBeInTheDocument();
  });

  test("shows ten releases first, the ones needing attention on top", async () => {
    get.mockResolvedValue({
      result: exportWith("PREPARING", [...Array(11).fill("READY"), "FAILED"]),
    });
    renderBlock();

    await screen.findByText('seeAllReleases {"count":12}');
    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(10);
    expect(rows[0]).toHaveTextContent("Release 12");

    await userEvent.click(
      screen.getByRole("button", { name: /seeAllReleases/ })
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(12);
  });

  test("prepares the chosen format and gives focus back to the button", async () => {
    get.mockResolvedValue({ result: null });
    post.mockResolvedValue({ result: exportWith("PREPARING", ["QUEUED"]) });
    renderBlock();

    await userEvent.selectOptions(
      screen.getByLabelText("format"),
      screen.getByRole("option", { name: "WAV" })
    );
    await userEvent.click(screen.getByRole("button", { name: "prepare" }));

    expect(post).toHaveBeenCalledWith("v1/manage/artists/10/catalogExport", {
      format: "wav",
      asFaircampSite: false,
      linkPaymentsToInstance: false,
      includeProfile: true,
      includePosts: true,
    });
    expect(await screen.findByText("statusQueued")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "prepare" })).toHaveFocus();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  test("asks for support while preparing, then gives focus back to the button", async () => {
    fetchInstanceArtist.mockResolvedValue({ id: 1, urlSlug: "mirlo" });
    get.mockResolvedValue({ result: null });
    post.mockResolvedValue({ result: exportWith("PREPARING", ["QUEUED"]) });
    renderBlock();

    await waitFor(() => expect(fetchInstanceArtist).toHaveBeenCalled());
    await userEvent.click(screen.getByRole("button", { name: "prepare" }));

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("supportMessage");
    const support = screen.getByRole("link", { name: "supportButton" });
    expect(support).toHaveAttribute("href", "/mirlo/support");
    expect(support).toHaveAttribute("target", "_blank");

    await userEvent.click(screen.getByRole("button", { name: "supportClose" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "prepare" })).toHaveFocus();
  });

  test("shows the support message the admin wrote instead of the default", async () => {
    fetchInstanceArtist.mockResolvedValue({ id: 1, urlSlug: "mirlo" });
    useInstanceSettings.mockReturnValue({
      name: "Mirlo",
      supportMessage: "Please help us.",
    });
    get.mockResolvedValue({ result: null });
    post.mockResolvedValue({ result: exportWith("PREPARING", ["QUEUED"]) });
    renderBlock();

    await waitFor(() => expect(fetchInstanceArtist).toHaveBeenCalled());
    await userEvent.click(screen.getByRole("button", { name: "prepare" }));

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Please help us.");
    expect(dialog).not.toHaveTextContent("supportMessage");
  });

  test("closes the support message when preparing fails", async () => {
    fetchInstanceArtist.mockResolvedValue({ id: 1, urlSlug: "mirlo" });
    get.mockResolvedValue({ result: null });
    post.mockRejectedValue(new Error("nope"));
    renderBlock();

    await waitFor(() => expect(fetchInstanceArtist).toHaveBeenCalled());
    await userEvent.click(screen.getByRole("button", { name: "prepare" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    );
  });

  test("doesn't mention Faircamp to label profiles", async () => {
    get.mockResolvedValue({ result: null });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <WithFormat isLabelProfile />
      </QueryClientProvider>
    );

    await waitFor(() => expect(get).toHaveBeenCalled());
    expect(screen.queryByLabelText("asFaircampSite")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^linkPayments/)).not.toBeInTheDocument();
  });

  test("only offers FLAC for a Faircamp site and asks about payments", async () => {
    get.mockResolvedValue({ result: null });
    post.mockResolvedValue({ result: exportWith("PREPARING", ["QUEUED"]) });
    renderBlock();

    await userEvent.selectOptions(
      screen.getByLabelText("format"),
      screen.getByRole("option", { name: "WAV" })
    );
    expect(screen.queryByLabelText(/^linkPayments/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByLabelText("asFaircampSite"));

    expect(
      screen.queryByRole("option", { name: /ALAC/ })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("option", { name: "WAV" })
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText("format")).toHaveValue("flac");
    await userEvent.click(screen.getByLabelText(/^linkPayments/));
    await userEvent.click(screen.getByRole("button", { name: "prepare" }));

    expect(post).toHaveBeenCalledWith("v1/manage/artists/10/catalogExport", {
      format: "flac",
      asFaircampSite: true,
      linkPaymentsToInstance: true,
      includeProfile: true,
      includePosts: true,
    });
  });

  test("keeps Faircamp ticked when it switches back to an existing plain export", async () => {
    get.mockImplementation((url: string) =>
      Promise.resolve({
        result: url.includes("flac") ? exportWith("READY", ["READY"]) : null,
      })
    );
    renderBlock();

    await waitFor(() => expect(get).toHaveBeenCalled());
    await userEvent.selectOptions(
      screen.getByLabelText("format"),
      screen.getByRole("option", { name: "WAV" })
    );
    await userEvent.click(screen.getByLabelText("asFaircampSite"));

    await screen.findByText("archiveExpired");
    expect(screen.getByLabelText("asFaircampSite")).toBeChecked();
  });

  test("shows the stored Faircamp choices of an export", async () => {
    get.mockResolvedValue({
      result: {
        ...exportWith("READY", ["READY"]),
        asFaircampSite: true,
        linkPaymentsToInstance: true,
      },
    });
    renderBlock();

    await waitFor(() =>
      expect(screen.getByLabelText("asFaircampSite")).toBeChecked()
    );
    expect(screen.getByLabelText(/^linkPayments/)).toBeChecked();
  });
});
