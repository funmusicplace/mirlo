import { http, HttpResponse } from "msw";

import type { MfaStatus } from "../src/queries/mfa";
import { USER_EXAMPLE } from "../test/mocks";

export const ADMIN_NEEDING_VERIFICATION: LoggedInUser = {
  ...USER_EXAMPLE,
  isAdmin: false,
  needsAdminVerification: true,
};

export const VERIFIED_ADMIN: LoggedInUser = { ...USER_EXAMPLE, isAdmin: true };

export const SECURITY_KEY = {
  id: "key-1",
  name: "YubiKey",
  createdAt: "2026-11-01T00:00:00.000Z",
  lastUsedAt: "2026-12-01T00:00:00.000Z",
};

export const mfaStatus = (overrides: Partial<MfaStatus> = {}): MfaStatus => ({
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
});

export const mfaHandlers = (status: MfaStatus, user: LoggedInUser) => ({
  auth: [
    http.get("*/auth/profile", () => HttpResponse.json({ result: user })),
    http.post("*/auth/refresh", () => HttpResponse.json({})),
  ],
  mfa: [
    http.get("*/auth/mfa", () => HttpResponse.json({ result: status })),
    http.put("*/auth/mfa/requirement", async ({ request }) =>
      HttpResponse.json({ result: await request.json() })
    ),
  ],
});

export const withoutWebAuthn = () => {
  const original = window.PublicKeyCredential;
  Object.defineProperty(window, "PublicKeyCredential", {
    value: undefined,
    configurable: true,
    writable: true,
  });
  return () => {
    Object.defineProperty(window, "PublicKeyCredential", {
      value: original,
      configurable: true,
      writable: true,
    });
  };
};
