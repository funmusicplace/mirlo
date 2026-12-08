import { render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, test, vi } from "vitest";

import Index from "./Index";

const { post, refreshLoggedInUser } = vi.hoisted(() => ({
  post: vi.fn(() => Promise.resolve({})),
  refreshLoggedInUser: vi.fn(() => Promise.resolve()),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("services/api", () => ({ default: { post } }));
vi.mock("state/AuthContext", () => ({
  useAuthContext: () => ({ refreshLoggedInUser }),
}));
vi.mock("state/SnackbarContext", () => ({ useSnackbar: () => vi.fn() }));

describe("email confirmation", () => {
  test("confirms once and refreshes the logged-in user", async () => {
    render(
      <MemoryRouter
        initialEntries={[
          "/confirm?token=abc&id=3&client=1&accountType=listener",
        ]}
      >
        <Index />
      </MemoryRouter>
    );

    expect(await screen.findByText("redirecting")).toBeInTheDocument();
    await waitFor(() => expect(refreshLoggedInUser).toHaveBeenCalled());
    expect(post).toHaveBeenCalledTimes(1);
  });
});
