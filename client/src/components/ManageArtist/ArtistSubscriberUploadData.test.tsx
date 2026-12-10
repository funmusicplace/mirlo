import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { describe, expect, test, vi, beforeEach } from "vitest";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));

vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();
  return { ...actual, useQuery: vi.fn() };
});

vi.mock("queries", () => ({
  queryManagedArtistSubscriptionTiers: vi.fn(() => ({ queryKey: ["tiers"] })),
  queryManagedArtist: vi.fn(() => ({ queryKey: ["artist"] })),
}));

// Render the modal contents inline regardless of open state so the tier
// selector and upload controls are queryable without driving the dropdown.
vi.mock("components/common/Modal", () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));

const csvReader = vi.hoisted(() => ({
  onUploadAccepted: undefined as
    | ((results: { data: string[][] }) => void)
    | undefined,
}));

vi.mock("react-papaparse", () => ({
  useCSVReader: () => ({
    CSVReader: ({
      children,
      onUploadAccepted,
    }: {
      children: (props: Record<string, unknown>) => React.ReactNode;
      onUploadAccepted: (results: { data: string[][] }) => void;
    }) => {
      csvReader.onUploadAccepted = onUploadAccepted;
      return children({
        getRootProps: () => ({}),
        acceptedFile: null,
        ProgressBar: () => null,
        getRemoveFileProps: () => ({}),
      });
    },
  }),
}));

const mockPost = vi.fn();
vi.mock("services/api", () => ({
  default: {
    post: (...args: unknown[]) => mockPost(...args),
  },
}));

vi.mock("state/SnackbarContext", () => ({
  useSnackbar: () => vi.fn(),
}));

vi.mock("state/ArtistContext", () => ({
  useArtistContext: () => ({
    state: { artist: { id: 1, userId: 5, name: "Test Artist" } },
  }),
}));

import { useQuery } from "@tanstack/react-query";

import ArtistSubscriberUploadData from "./ArtistSubscriberUploadData";

// ---- fixtures ---------------------------------------------------------------

const tiers = [
  { id: 1, name: "Followers", isDefaultTier: true, interval: "MONTH" },
  { id: 2, name: "Gold", isDefaultTier: false, interval: "MONTH" },
];

const mockTiers = (results: object[] = tiers, canImportSubscribers = true) => {
  vi.mocked(useQuery).mockImplementation(
    () => ({ data: { results, canImportSubscribers } }) as any
  );
};

// ---- tests ------------------------------------------------------------------

describe("ArtistSubscriberUploadData", () => {
  beforeEach(() => {
    mockPost.mockReset();
    mockPost.mockResolvedValue({ message: "Success" });
    mockTiers();
  });

  test("renders an option for each tier and defaults to the default tier", () => {
    render(<ArtistSubscriberUploadData onDone={vi.fn()} />);

    const select = screen.getByRole("combobox");
    // Default selection is the isDefaultTier ("Followers", id 1).
    expect(select).toHaveValue("1");

    expect(screen.getByRole("option", { name: "Gold" })).toBeInTheDocument();
    // The default tier's label is built with the tierFollowLabel key.
    expect(
      screen.getByRole("option", { name: "tierFollowLabel" })
    ).toBeInTheDocument();
  });

  test("posts the default tier id when uploading pasted emails", async () => {
    const user = userEvent.setup();
    render(<ArtistSubscriberUploadData onDone={vi.fn()} />);

    await user.type(
      screen.getByPlaceholderText("email1@example.com, email2@example.com"),
      "fan@example.com"
    );
    await user.click(screen.getByLabelText("confirmNoSpam"));
    await user.click(screen.getByRole("button", { name: "next" }));

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith("manage/artists/1/subscribers", {
        subscribers: [{ email: "fan@example.com" }],
        artistSubscriptionTierId: 1,
        confirmedNoSpam: true,
      })
    );
  });

  test("posts the chosen tier id after selecting a different tier", async () => {
    const user = userEvent.setup();
    const onDone = vi.fn();
    render(<ArtistSubscriberUploadData onDone={onDone} />);

    await user.selectOptions(screen.getByRole("combobox"), "2");

    await user.type(
      screen.getByPlaceholderText("email1@example.com, email2@example.com"),
      "fan@example.com"
    );
    await user.click(screen.getByLabelText("confirmNoSpam"));
    await user.click(screen.getByRole("button", { name: "next" }));

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith("manage/artists/1/subscribers", {
        subscribers: [{ email: "fan@example.com" }],
        artistSubscriptionTierId: 2,
        confirmedNoSpam: true,
      })
    );
    expect(onDone).toHaveBeenCalled();
  });

  test("does not render the tier selector when there are no tiers", () => {
    mockTiers([]);
    render(<ArtistSubscriberUploadData onDone={vi.fn()} />);

    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  test("doesn't upload until the artist confirms the list isn't spam", async () => {
    const user = userEvent.setup();
    render(<ArtistSubscriberUploadData onDone={vi.fn()} />);

    await user.type(
      screen.getByPlaceholderText("email1@example.com, email2@example.com"),
      "fan@example.com"
    );
    expect(screen.getByRole("button", { name: "next" })).toBeDisabled();
  });

  test("explains that importing needs a verified payment account", () => {
    mockTiers(tiers, false);
    render(<ArtistSubscriberUploadData onDone={vi.fn()} />);

    expect(screen.getByText("importNeedsVerifiedPayments")).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  test("lists the emails of a CSV that has rows shorter than the header", () => {
    render(<ArtistSubscriberUploadData onDone={vi.fn()} />);

    act(() =>
      csvReader.onUploadAccepted?.({
        data: [
          ["Last Name", "First Name", "Email", "Mobile Phone", "Notes"],
          ["", "", "fan@example.com", "", "0"],
          ["met at a show"],
          ["Doe", "Jane", "jane@example.com", "", ""],
          [""],
        ],
      })
    );

    expect(screen.getByText("fan@example.com")).toBeInTheDocument();
    expect(screen.getByText("jane@example.com")).toBeInTheDocument();
  });
});
