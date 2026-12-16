import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import React from "react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, test, vi } from "vitest";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { t: (key: string) => key },
  }),
}));

const mockConnectedApps = vi.hoisted(() => ({ current: [] as unknown[] }));
vi.mock("queries/oauth", () => ({
  queryConnectedApps: (userId: number) => ({
    queryKey: ["fetchConnectedApps", { userId }],
    queryFn: () => Promise.resolve(mockConnectedApps.current),
  }),
  useRevokeConnectedAppMutation: () => ({ mutate: vi.fn(), isPending: false }),
}));

const mockInstanceSettings = vi.hoisted(() => ({
  current: {} as { subsonic?: boolean },
}));
vi.mock("queries/instanceSettings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("queries/instanceSettings")>()),
  useInstanceSettings: () => mockInstanceSettings.current,
}));
const fetchSubsonicCredential = vi.hoisted(() =>
  vi.fn(() => Promise.resolve(null))
);
vi.mock("queries/subsonic", () => ({
  querySubsonicCredential: (userId: number, enabled = true) => ({
    queryKey: ["fetchSubsonicCredential", { userId }],
    queryFn: fetchSubsonicCredential,
    enabled,
  }),
  useCreateSubsonicCredentialMutation: () => ({
    mutate: vi.fn(),
    isPending: false,
  }),
  useDeleteSubsonicCredentialMutation: () => ({
    mutate: vi.fn(),
    isPending: false,
  }),
}));

const mockUser = vi.hoisted(() => ({
  current: { id: 1, isAdmin: false } as Record<string, unknown>,
}));
vi.mock("state/AuthContext", () => ({
  useAuthContext: () => ({
    user: {
      email: "a@example.com",
      name: "A",
      artists: [],
      ...mockUser.current,
    },
  }),
}));
vi.mock("state/SnackbarContext", () => ({ useSnackbar: () => vi.fn() }));
vi.mock("utils/useConfirm", () => ({ useConfirm: () => ({ ask: vi.fn() }) }));
vi.mock("queries", () => ({
  useProfileMutation: () => ({ mutateAsync: vi.fn() }),
  queryListenerProfile: () => ({
    queryKey: ["fetchListenerProfile"],
    queryFn: () => Promise.resolve(null),
  }),
}));
vi.mock("components/Admin/Security/OwnSecondFactors", () => ({
  default: () => <p>own second factors</p>,
}));
vi.mock("components/Profile/DeleteAccount", () => ({
  default: () => <p>delete account</p>,
}));
vi.mock("components/ManageArtist/CountrySelectForm", () => ({
  default: () => <p>currency</p>,
}));
vi.mock("components/CanCreateArtists", () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import Account from "./Index";

const renderAccount = (
  user: Record<string, unknown>,
  connectedApps: unknown[] = [],
  instanceSettings: { subsonic?: boolean } = {}
) => {
  mockUser.current = { id: 1, ...user };
  mockConnectedApps.current = connectedApps;
  mockInstanceSettings.current = instanceSettings;
  fetchSubsonicCredential.mockClear();
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <Account />
      </MemoryRouter>
    </QueryClientProvider>
  );
};

const navLabels = () =>
  screen
    .getByRole("navigation", { name: "accountSectionsNav" })
    .querySelectorAll("a");

describe("Account page", () => {
  test("lists the sections in order, without connected apps when there are none", async () => {
    renderAccount({ isAdmin: false });

    await screen.findByText("delete account");
    expect([...navLabels()].map((a) => a.textContent)).toEqual([
      "accountDetails",
      "notificationSettings",
      "security",
      "deleteAccountSection",
    ]);
    expect(document.getElementById("account-connected-apps")).toBeNull();
    expect(fetchSubsonicCredential).not.toHaveBeenCalled();
  });

  test("shows connected apps before deleting the account once there are some", async () => {
    renderAccount({ isAdmin: false }, [
      {
        id: "app",
        name: "Some app",
        url: null,
        scopes: ["api"],
        createdAt: null,
        lastUsedAt: null,
      },
    ]);

    expect(await screen.findByText("Some app")).toBeInTheDocument();
    expect([...navLabels()].map((a) => a.textContent)).toContain(
      "connectedApps"
    );
  });

  test("lists Subsonic apps between connected apps and deleting the account when the instance offers Subsonic", async () => {
    renderAccount(
      { isAdmin: false },
      [
        {
          id: "app",
          name: "Some app",
          url: null,
          scopes: ["api"],
          createdAt: null,
          lastUsedAt: null,
        },
      ],
      { subsonic: true }
    );

    expect(screen.queryByRole("link", { name: "subsonicApps" })).toBeNull();
    await screen.findByRole("link", { name: "subsonicApps" });
    expect([...navLabels()].map((a) => a.textContent)).toEqual([
      "accountDetails",
      "notificationSettings",
      "security",
      "connectedApps",
      "subsonicApps",
      "deleteAccountSection",
    ]);
    expect(document.getElementById("account-subsonic")).toBeInTheDocument();
  });

  test("puts the email, name, label and currency under account details", () => {
    renderAccount({ isAdmin: false });

    const details = document.getElementById("account-details")!;
    expect(details).toContainElement(screen.getByLabelText("email"));
    expect(details).toContainElement(screen.getByLabelText("name"));
    expect(details).toContainElement(screen.getByText("isLabelAccount"));
    expect(details).toContainElement(screen.getByText("currency"));
    const notifications = document.getElementById("account-notifications")!;
    expect(notifications).toContainElement(
      screen.getByLabelText("accountingEmail")
    );
  });

  test("shows second factors in security only to admins", () => {
    renderAccount({ isAdmin: false });
    const security = document.getElementById("account-security")!;
    expect(security).toContainElement(screen.getByText("resetPasswordLink"));
    expect(screen.queryByText("own second factors")).toBeNull();
  });

  test("shows an admin their second factors above the password link", () => {
    renderAccount({ isAdmin: true });

    const factors = screen.getByText("own second factors");
    expect(document.getElementById("account-security")).toContainElement(
      factors
    );
    expect(
      factors.compareDocumentPosition(screen.getByText("resetPasswordLink")) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });
});
