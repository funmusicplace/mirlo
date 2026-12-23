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

vi.mock("components/Admin/AddUsersModal", () => ({ default: () => null }));

import Index from "./Index";

describe("admin users", () => {
  test("searches by email on the first click of Filter", async () => {
    vi.mocked(api.getMany).mockResolvedValue({ results: [] } as never);
    render(
      <MemoryRouter initialEntries={["/admin/users"]}>
        <Index />
      </MemoryRouter>
    );

    await userEvent.type(
      screen.getByRole("textbox", { name: "email" }),
      "someone@example.com"
    );
    await userEvent.click(screen.getByRole("button", { name: "Filter" }));

    await waitFor(() =>
      expect(vi.mocked(api.getMany).mock.calls.at(-1)?.[0]).toContain(
        "email=someone%40example.com"
      )
    );
  });
});
