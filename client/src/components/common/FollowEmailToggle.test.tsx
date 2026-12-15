import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as fetchWrapper from "queries/fetch/fetchWrapper";
import React from "react";
import { useAuthContext } from "state/AuthContext";
import { beforeEach, describe, expect, test, vi } from "vitest";

import FollowEmailToggle from "./FollowEmailToggle";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("state/AuthContext", () => ({
  useAuthContext: vi.fn(),
}));

vi.mock("queries/fetch/fetchWrapper", () => ({
  put: vi.fn().mockResolvedValue(undefined),
}));

const ARTIST = { id: 7, name: "Lumen Tide" };

const loggedInFollowing = (receiveEmail?: boolean) =>
  vi.mocked(useAuthContext).mockReturnValue({
    user: {
      id: 42,
      artistUserSubscriptions: [
        {
          receiveEmail,
          artistSubscriptionTier: { artistId: ARTIST.id, isDefaultTier: true },
        },
      ],
    },
    refreshLoggedInUser: vi.fn(),
  } as unknown as ReturnType<typeof useAuthContext>);

const renderToggle = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FollowEmailToggle artist={ARTIST} />
    </QueryClientProvider>
  );

describe("FollowEmailToggle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("is on for a follow that gets emails", () => {
    loggedInFollowing(true);
    renderToggle();
    expect(
      screen.getByRole("switch", { name: "emailMeUpdates" })
    ).toBeChecked();
  });

  test("is off for a follow without emails", () => {
    loggedInFollowing(false);
    renderToggle();
    expect(
      screen.getByRole("switch", { name: "emailMeUpdates" })
    ).not.toBeChecked();
  });

  test("turns emails off for the artist", async () => {
    loggedInFollowing(true);
    renderToggle();

    await userEvent.click(screen.getByRole("switch"));

    await waitFor(() =>
      expect(fetchWrapper.put).toHaveBeenCalledWith("v1/artists/7/follow", {
        receiveEmail: false,
      })
    );
  });

  test("isn't shown for an artist the user doesn't follow", () => {
    vi.mocked(useAuthContext).mockReturnValue({
      user: { id: 42, artistUserSubscriptions: [] },
      refreshLoggedInUser: vi.fn(),
    } as unknown as ReturnType<typeof useAuthContext>);
    renderToggle();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
  });
});
