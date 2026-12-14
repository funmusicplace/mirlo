import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { queryInstanceSettings } from "queries/instanceSettings";
import React from "react";
import { MemoryRouter } from "react-router-dom";
import api, { APIResponseError } from "services/api";
import { DEFAULT_INSTANCE_SETTINGS } from "utils/instanceSettings";
import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { level?: number }) =>
      opts?.level === undefined ? key : `${key} ${opts.level}`,
    i18n: { language: "en" },
  }),
  Trans: ({ i18nKey }: { i18nKey: string }) => <>{i18nKey}</>,
}));

vi.mock("queries/settings", () => ({
  queryFeaturedArtists: () => ({
    queryKey: ["fetchFeaturedArtists"],
    queryFn: () => Promise.resolve([]),
  }),
  queryInstanceArtist: () => ({
    queryKey: ["fetchInstanceArtist"],
    queryFn: () => Promise.resolve(null),
  }),
}));

vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

vi.mock("services/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("services/api")>()),
  default: {
    get: vi.fn(),
    post: vi.fn(),
    getMany: vi.fn().mockResolvedValue({ results: [] }),
  },
}));

vi.mock("components/Admin/Security/SecondFactorRequirementSettings", () => ({
  default: () => <button>second factor requirement</button>,
}));

const mockSnackbar = vi.fn();
vi.mock("state/SnackbarContext", () => ({
  useSnackbar: () => mockSnackbar,
}));

import Settings from "./Index";

// ---- fixtures ---------------------------------------------------------------

function makeSettings(overrides: object = {}) {
  return {
    result: {
      isClosedToPublicArtistSignup: false,
      showQueueDashboard: false,
      cdnUrl: "https://cdn.example.com",
      terms: "Terms text",
      privacyPolicy: "Privacy text",
      cookiePolicy: "Cookie text",
      contentPolicy: "Content text",
      defconLevel: 0,
      settings: {
        platformPercent: 10,
        instanceCustomization: {
          title: "Nightjar",
          contactEmail: "hello@nightjar.test",
          colors: {
            button: "#be3455",
            buttonText: "#ffffff",
            background: "#ffffff",
            text: "#000000",
          },
        },
        stripe: {
          key: "",
          keyConfigured: false,
          webhookConnectSigningSecret: "",
        },
        emailProvider: {
          provider: "sendgrid" as const,
          fromEmail: "hello@example.com",
          sendgrid: { apiKey: "" },
          mailgun: { apiKey: "", domain: "" },
        },
        cloudflareTurnstileSecret: "cf-secret",
        trustLevelNames: ["Newcomer", "Member"],
      },
      bucketNames: { prefix: "" },
      ...overrides,
    },
  };
}

// ---- helpers ----------------------------------------------------------------

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

function renderSettings() {
  return render(
    <MemoryRouter>
      <Settings />
    </MemoryRouter>,
    { wrapper: createWrapper() }
  );
}

// ---- tests ------------------------------------------------------------------

describe("Settings", () => {
  beforeEach(() => {
    vi.mocked(api.get).mockResolvedValue(makeSettings() as any);
    vi.mocked(api.post).mockImplementation(async (_endpoint, body) => ({
      result: body,
    }));
    mockSnackbar.mockClear();
  });

  test("fetches settings on mount and populates the form", async () => {
    renderSettings();

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith("admin/settings/");
    });

    expect(
      await screen.findByDisplayValue("https://cdn.example.com")
    ).toBeInTheDocument();
    expect(screen.getByDisplayValue("10")).toBeInTheDocument();
  });

  test("shows success snackbar after settings load", async () => {
    renderSettings();

    await waitFor(() => {
      expect(mockSnackbar).toHaveBeenCalledWith("Settings loaded", {
        type: "success",
      });
    });
  });

  test("shows placeholder when stripe key is already configured", async () => {
    vi.mocked(api.get).mockResolvedValue(
      makeSettings({
        settings: {
          ...makeSettings().result.settings,
          stripe: { key: "", keyConfigured: true },
        },
      }) as any
    );

    renderSettings();

    await waitFor(() => {
      expect(
        screen.getByPlaceholderText("stripeKeyPlaceholderConfigured")
      ).toBeInTheDocument();
    });
  });

  test("shows 'No key set' placeholder when stripe key is not configured", async () => {
    renderSettings();

    await waitFor(() => {
      expect(
        screen.getByPlaceholderText("stripeKeyPlaceholderEmpty")
      ).toBeInTheDocument();
    });
  });

  test("submits form with correct payload", async () => {
    renderSettings();

    await waitFor(() => screen.getByDisplayValue("10"));

    await userEvent.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        "admin/settings",
        expect.objectContaining({
          cdnUrl: "https://cdn.example.com",
          terms: "Terms text",
          showQueueDashboard: false,
          isClosedToPublicArtistSignup: false,
          settings: expect.objectContaining({
            platformPercent: 10,
          }),
          bucketNames: { prefix: "" },
        })
      );
    });
  });

  test("sends the bucket prefix", async () => {
    renderSettings();

    await waitFor(() => screen.getByDisplayValue("10"));

    await userEvent.type(
      document.getElementById("input-bucket-prefix") as HTMLInputElement,
      "staging-"
    );

    await userEvent.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        "admin/settings",
        expect.objectContaining({ bucketNames: { prefix: "staging-" } })
      );
    });
  });

  test("shows success snackbar after successful save", async () => {
    renderSettings();

    await waitFor(() => screen.getByDisplayValue("10"));
    mockSnackbar.mockClear();

    await userEvent.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => {
      expect(mockSnackbar).toHaveBeenCalledWith("Settings updated", {
        type: "success",
      });
    });
  });

  test("shows warning snackbar when save fails", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("Network error"));

    renderSettings();

    await waitFor(() => screen.getByDisplayValue("10"));
    mockSnackbar.mockClear();

    await userEvent.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => {
      expect(mockSnackbar).toHaveBeenCalledWith("Oops something went wrong", {
        type: "warning",
      });
    });
  });

  test("shows the reason given by the API when it refuses the save", async () => {
    vi.mocked(api.post).mockRejectedValue(
      new APIResponseError("The logo must be an SVG or PNG file.", 400, {})
    );

    renderSettings();

    await waitFor(() => screen.getByDisplayValue("10"));
    mockSnackbar.mockClear();

    await userEvent.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => {
      expect(mockSnackbar).toHaveBeenCalledWith(
        "The logo must be an SVG or PNG file.",
        { type: "warning" }
      );
    });
  });

  test("fills trust level names with defaults when unset", async () => {
    renderSettings();

    await waitFor(() => screen.getByDisplayValue("10"));

    expect(screen.getByLabelText("trustLevelName 0")).toHaveValue("Newcomer");
    expect(screen.getByLabelText("trustLevelName 1")).toHaveValue("Member");
    expect(screen.getByLabelText("trustLevelName 2")).toHaveValue("Regular");
    expect(screen.getByLabelText("trustLevelName 3")).toHaveValue("Trusted");
  });

  test("submits edited trust level names", async () => {
    renderSettings();

    await waitFor(() => screen.getByDisplayValue("10"));

    const input = screen.getByLabelText("trustLevelName 3");
    await userEvent.clear(input);
    await userEvent.type(input, "Veteran");
    await userEvent.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        "admin/settings",
        expect.objectContaining({
          settings: expect.objectContaining({
            trustLevelNames: ["Newcomer", "Member", "Regular", "Veteran"],
          }),
        })
      );
    });
  });

  test("populates the instance name from the settings", async () => {
    vi.mocked(api.get).mockResolvedValue(
      makeSettings({
        settings: {
          platformPercent: 10,
          instanceCustomization: { title: "Nightjar" },
        },
      }) as any
    );
    renderSettings();

    await waitFor(() => screen.getByDisplayValue("10"));

    expect(screen.getByLabelText("instanceName")).toHaveValue("Nightjar");
  });

  test("submits the edited instance name", async () => {
    renderSettings();

    await waitFor(() => screen.getByDisplayValue("10"));

    await userEvent.type(screen.getByLabelText("instanceName"), "Nightjar");
    await userEvent.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        "admin/settings",
        expect.objectContaining({
          settings: expect.objectContaining({
            instanceCustomization: expect.objectContaining({
              title: "Nightjar",
            }),
          }),
        })
      );
    });
  });

  test("submits the edited contact email", async () => {
    renderSettings();

    await waitFor(() => screen.getByDisplayValue("10"));

    await userEvent.clear(screen.getByLabelText("contactEmail"));
    await userEvent.type(
      screen.getByLabelText("contactEmail"),
      "help@nightjar.test"
    );
    await userEvent.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        "admin/settings",
        expect.objectContaining({
          settings: expect.objectContaining({
            instanceCustomization: expect.objectContaining({
              contactEmail: "help@nightjar.test",
            }),
          }),
        })
      );
    });
  });

  test("refuses to save a contact email that is not an email address", async () => {
    vi.mocked(api.post).mockClear();
    renderSettings();

    await waitFor(() => screen.getByDisplayValue("10"));

    await userEvent.clear(screen.getByLabelText("contactEmail"));
    await userEvent.type(
      screen.getByLabelText("contactEmail"),
      "admin@localhost"
    );
    await userEvent.click(screen.getByRole("button", { name: /save/i }));

    expect(await screen.findByText("contactEmailInvalid")).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  test("links to the setup guide while the setup is not finished", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData(queryInstanceSettings().queryKey, {
      ...DEFAULT_INSTANCE_SETTINGS,
      setupStage: "guide",
    });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <Settings />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => screen.getByDisplayValue("10"));

    expect(screen.getByText("setupGuideUnfinished")).toBeInTheDocument();
  });

  test("shows the second factor requirement in the security section, outside the settings form", async () => {
    renderSettings();

    await waitFor(() => screen.getByDisplayValue("10"));

    const secondFactors = screen.getByText("second factor requirement");
    expect(secondFactors.closest("#settings-security")).not.toBeNull();
    expect(secondFactors.closest("form")).toBeNull();
    expect(
      secondFactors.compareDocumentPosition(
        screen.getByLabelText("cloudflareTurnstileSiteKey")
      ) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  test("still saves the security fields from outside the form", async () => {
    vi.mocked(api.post).mockResolvedValue(makeSettings() as never);
    renderSettings();

    await waitFor(() => screen.getByDisplayValue("10"));
    await userEvent.type(
      screen.getByLabelText("cloudflareTurnstileSiteKey"),
      "site-key"
    );
    await userEvent.click(screen.getByRole("button", { name: "save" }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "admin/settings",
        expect.objectContaining({
          settings: expect.objectContaining({
            cloudflareTurnstileSiteKey: "site-key",
          }),
        })
      )
    );
  });

  test("hides the setup guide link once the setup is done", async () => {
    renderSettings();

    await waitFor(() => screen.getByDisplayValue("10"));

    expect(screen.queryByText("setupGuideUnfinished")).not.toBeInTheDocument();
  });

  test("renders all section headings", async () => {
    renderSettings();

    await waitFor(() => screen.getByDisplayValue("10"));

    expect(screen.getByText("generalSettings")).toBeInTheDocument();
    expect(screen.getByText("stripeSettings")).toBeInTheDocument();
    expect(screen.getByText("emailSettings")).toBeInTheDocument();
    expect(screen.getByText("storage")).toBeInTheDocument();
    expect(screen.getByText("trustLevels")).toBeInTheDocument();
    expect(screen.getByText("security")).toBeInTheDocument();
  });

  test("registers the Stripe webhook and shows the secret as configured", async () => {
    vi.mocked(api.post).mockResolvedValue({
      result: { webhookEndpointId: "we_new" },
    } as any);
    renderSettings();

    await userEvent.click(
      await screen.findByRole("button", { name: "stripeWebhookRegister" })
    );

    expect(api.post).toHaveBeenCalledWith("admin/stripeWebhook", {});
    expect(
      await screen.findByPlaceholderText(
        "stripeWebhookSecretPlaceholderConfigured"
      )
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "stripeWebhookSync" })
    ).toBeInTheDocument();
  });
});
