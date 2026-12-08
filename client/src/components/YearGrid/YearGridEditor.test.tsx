import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ManagedArtist } from "queries/artists";
import React from "react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, test, vi } from "vitest";

import YearGridEditor from "./YearGridEditor";
import { supportedProfiles } from "./yearGridFixtures";

const { save, supported } = vi.hoisted(() => {
  let resolve: (value: unknown) => void = () => {};
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { save: vi.fn(), supported: { promise, resolve } };
});

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en", resolvedLanguage: "en" },
  }),
}));
vi.mock("queries", () => ({
  queryArtist: () => ({ queryKey: ["artist"], queryFn: () => ({}) }),
}));
vi.mock("queries/yearGrids", () => ({
  queryManagedYearGrid: () => ({
    queryKey: ["managed"],
    queryFn: () => ({
      kind: "RELEASES",
      items: [1000, 1001],
      headline: null,
      description: null,
      publishedAt: "2026-12-01T00:00:00Z",
    }),
  }),
  querySupportedProfiles: () => ({
    queryKey: ["supported"],
    queryFn: () => supported.promise,
  }),
  useSaveYearGridMutation: () => ({ mutateAsync: save, isPending: false }),
}));
vi.mock("./YearGridShareActions", () => ({
  PublishedYearGridShareActions: () => null,
}));
vi.mock("services/useErrorHandler", () => ({ default: () => vi.fn() }));
vi.mock("state/SnackbarContext", () => ({ useSnackbar: () => vi.fn() }));

describe("YearGridEditor", () => {
  test("can't save until the supported list has loaded", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <YearGridEditor
            profile={{ id: 5, urlSlug: "me" } as ManagedArtist}
            userId={3}
            year="2026"
          />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const unpublish = await screen.findByRole("button", { name: "unpublish" });
    expect(unpublish).toBeDisabled();

    supported.resolve(supportedProfiles(2));
    await waitFor(() => expect(unpublish).toBeEnabled());
    await userEvent.click(unpublish);
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ items: [1000, 1001], published: false })
    );
  });
});
