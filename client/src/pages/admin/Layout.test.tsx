import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import React from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import api from "services/api";
import { describe, expect, test, vi } from "vitest";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  Trans: ({ i18nKey }: { i18nKey: string }) => <>{i18nKey}</>,
}));

vi.mock("services/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("services/api")>()),
  default: { get: vi.fn() },
}));

import Layout from "./Layout";

const renderLayout = (adminSecondFactorRequired: boolean) => {
  vi.mocked(api.get).mockResolvedValue({
    result: { adminSecondFactorRequired },
  } as never);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/admin/users"]}>
        <Routes>
          <Route path="/admin" element={<Layout />}>
            <Route path="users" element={<p>users page</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
};

describe("admin Layout", () => {
  test("warns on every admin page while admins don't need a second factor", async () => {
    renderLayout(false);

    expect(
      await screen.findByText("secondFactorNotRequired")
    ).toBeInTheDocument();
    expect(screen.getByText("users page")).toBeInTheDocument();
  });

  test("doesn't warn once a second factor is required", async () => {
    renderLayout(true);

    await screen.findByText("users page");
    await vi.waitFor(() => expect(api.get).toHaveBeenCalled());
    expect(screen.queryByText("secondFactorNotRequired")).toBeNull();
  });
});
