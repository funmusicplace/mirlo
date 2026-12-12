import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { get, post, put } from "queries/fetch/fetchWrapper";
import React from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en" },
  }),
}));

vi.mock("@simplewebauthn/browser", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@simplewebauthn/browser")>()),
  startRegistration: vi.fn(),
  startAuthentication: vi.fn(),
}));

vi.mock("queries/fetch/fetchWrapper", () => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
}));

const authState: { user: Partial<LoggedInUser> | null | undefined } = {
  user: undefined,
};
vi.mock("state/AuthContext", () => ({
  useAuthContext: () => ({
    user: authState.user,
    refreshLoggedInUser: vi.fn(),
  }),
}));

import AdminOnly from "./AdminOnly";

const KEYS = [
  {
    id: "key-1",
    name: "YubiKey",
    createdAt: "2026-11-01T00:00:00.000Z",
    lastUsedAt: null,
  },
];

const status = (overrides: object) => ({
  result: {
    verified: false,
    secondFactorRequired: true,
    canDecideRequirement: false,
    webauthnOrigin: window.location.origin,
    verifiedUntil: null,
    hasFactors: false,
    totpEnabled: false,
    recoveryCodesRemaining: 0,
    securityKeys: [],
    ...overrides,
  },
});

function renderAdminOnly() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <AdminOnly>
        <p>admin tools</p>
      </AdminOnly>
    </QueryClientProvider>
  );
}

describe("AdminOnly", () => {
  beforeEach(() => {
    vi.mocked(get).mockReset();
    vi.mocked(post).mockReset();
    vi.mocked(put).mockReset();
    Object.defineProperty(window, "isSecureContext", {
      value: true,
      configurable: true,
    });
    vi.stubGlobal("PublicKeyCredential", class {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("asks whether to require a second factor before anyone has one", async () => {
    authState.user = { isAdmin: false, needsAdminVerification: true };
    vi.mocked(get).mockResolvedValue(status({ canDecideRequirement: true }));
    vi.mocked(put).mockResolvedValue({ result: { required: false } });
    renderAdminOnly();

    expect(await screen.findByText("requirementTitle")).toBeInTheDocument();
    expect(screen.queryByText("gateIntroSetup")).not.toBeInTheDocument();

    await userEvent.click(screen.getByText("dontRequireSecondFactor"));

    await waitFor(() =>
      expect(put).toHaveBeenCalledWith("auth/mfa/requirement", {
        required: false,
      })
    );
  });

  test("goes to set up a second factor on yes without saving anything", async () => {
    authState.user = { isAdmin: false, needsAdminVerification: true };
    vi.mocked(get).mockResolvedValue(status({ canDecideRequirement: true }));
    renderAdminOnly();

    await userEvent.click(await screen.findByText("requireSecondFactor"));

    expect(screen.getByText("gateIntroSetup")).toBeInTheDocument();
    expect(screen.queryByText("requirementTitle")).not.toBeInTheDocument();
    expect(put).not.toHaveBeenCalled();
  });

  test("warns and disables security keys where the browser can't use them", async () => {
    authState.user = { isAdmin: false, needsAdminVerification: true };
    vi.stubGlobal("PublicKeyCredential", undefined);
    vi.mocked(get).mockResolvedValue(status({}));
    renderAdminOnly();

    expect(await screen.findByText("webauthnUnavailable")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("securityKeyName"), "My key");
    expect(screen.getByText("addSecurityKey").closest("button")).toBeDisabled();
    expect(
      screen.getByText("useAuthenticatorApp").closest("button")
    ).toBeEnabled();
  });

  test("warns when the page isn't on the origin the server expects", async () => {
    authState.user = { isAdmin: false, needsAdminVerification: true };
    vi.mocked(get).mockResolvedValue(
      status({ webauthnOrigin: "https://mirlo.example" })
    );
    renderAdminOnly();

    expect(
      await screen.findByText("webauthnOriginMismatch")
    ).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("securityKeyName"), "My key");
    expect(screen.getByText("addSecurityKey").closest("button")).toBeEnabled();
  });

  test("shows the admin tools once the session is verified", () => {
    authState.user = { isAdmin: true };
    renderAdminOnly();

    expect(screen.getByText("admin tools")).toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });

  test("asks an admin without a second factor to set one up", async () => {
    authState.user = { isAdmin: false, needsAdminVerification: true };
    vi.mocked(get).mockResolvedValue(status({}));
    renderAdminOnly();

    expect(await screen.findByText("gateIntroSetup")).toBeInTheDocument();
    expect(screen.getByText("addSecurityKey")).toBeInTheDocument();
    expect(screen.getByText("useAuthenticatorApp")).toBeInTheDocument();
    expect(screen.queryByText("verifyWithSecurityKey")).not.toBeInTheDocument();
    expect(screen.queryByText("admin tools")).not.toBeInTheDocument();
  });

  test.each([
    ["addSecurityKey", "securityKey"],
    ["addPasskey", "passkey"],
  ])("%s asks for %s registration options", async (button, kind) => {
    authState.user = { isAdmin: false, needsAdminVerification: true };
    vi.mocked(get).mockResolvedValue(status({}));
    vi.mocked(post).mockResolvedValue({ result: {} });
    renderAdminOnly();

    await userEvent.type(
      await screen.findByLabelText("securityKeyName"),
      "My key"
    );
    await userEvent.click(screen.getByText(button));

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(
        "auth/mfa/webauthn/registration-options",
        { kind }
      )
    );
  });

  test("asks an admin with factors to verify with one of them", async () => {
    authState.user = { isAdmin: false, needsAdminVerification: true };
    vi.mocked(get).mockResolvedValue(
      status({
        hasFactors: true,
        totpEnabled: true,
        recoveryCodesRemaining: 10,
        securityKeys: [
          {
            id: "key-1",
            name: "YubiKey",
            createdAt: "2026-11-01T00:00:00.000Z",
            lastUsedAt: null,
          },
        ],
      })
    );
    vi.mocked(post).mockResolvedValue({ result: { verified: true } });
    renderAdminOnly();

    expect(await screen.findByText("gateIntroVerify")).toBeInTheDocument();
    expect(screen.getByText("verifyWithSecurityKey")).toBeInTheDocument();
    expect(screen.queryByText("addSecurityKey")).not.toBeInTheDocument();
    expect(screen.queryByText("admin tools")).not.toBeInTheDocument();

    await userEvent.type(screen.getByLabelText("authenticatorCode"), "123456");
    await userEvent.click(screen.getByText("verifyCode"));

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith("auth/mfa/totp/verify", {
        code: "123456",
      })
    );
  });

  test("hides the security key button when only an authenticator is set up", async () => {
    authState.user = { isAdmin: false, needsAdminVerification: true };
    vi.mocked(get).mockResolvedValue(
      status({ hasFactors: true, totpEnabled: true })
    );
    renderAdminOnly();

    expect(await screen.findByText("gateIntroVerify")).toBeInTheDocument();
    expect(screen.queryByText("verifyWithSecurityKey")).not.toBeInTheDocument();
    await userEvent.click(screen.getByText("useRecoveryCode"));
    expect(screen.getByLabelText("recoveryCode")).toBeInTheDocument();
  });
  test("points an admin with only security keys to a recovery code where the browser can't use them", async () => {
    authState.user = { isAdmin: false, needsAdminVerification: true };
    vi.stubGlobal("PublicKeyCredential", undefined);
    vi.mocked(get).mockResolvedValue(
      status({
        hasFactors: true,
        recoveryCodesRemaining: 10,
        securityKeys: KEYS,
      })
    );
    renderAdminOnly();

    const warning = await screen.findByText("webauthnUnavailableVerify");
    expect(screen.queryByText("webauthnUnavailable")).not.toBeInTheDocument();
    const button = screen.getByText("verifyWithSecurityKey").closest("button");
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-describedby", warning.id);
  });

  test("shows the question as the page title and moves focus to setup on yes", async () => {
    authState.user = { isAdmin: false, needsAdminVerification: true };
    vi.mocked(get).mockResolvedValue(status({ canDecideRequirement: true }));
    renderAdminOnly();

    expect(
      await screen.findByRole("heading", { level: 1, name: "requirementTitle" })
    ).toBeInTheDocument();
    expect(screen.queryByText("gateTitle")).not.toBeInTheDocument();

    await userEvent.click(screen.getByText("requireSecondFactor"));

    expect(screen.getByRole("heading", { name: "gateTitle" })).toHaveFocus();
  });
});
