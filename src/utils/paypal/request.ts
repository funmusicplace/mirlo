import logger from "../../logger";
import { getSiteSettings, SettingsType } from "../settings";

import { isPayPalSandbox } from ".";

type PayPalCredentials = {
  baseUrl: string;
  clientId: string;
  clientSecret: string;
  attributionId: string;
  partnerMerchantId: string;
  sandbox: boolean;
};

export class PayPalError extends Error {
  constructor(
    public readonly status: number,
    public readonly debugId: string | null,
    public readonly body: unknown
  ) {
    super(`PayPal responded ${status} (debug id ${debugId ?? "none"})`);
  }
}

const PAYPAL_TIMEOUT_MS = 15_000;

const REDACTED_KEYS = new Set([
  "email",
  "email_address",
  "primary_email",
  "name",
  "given_name",
  "surname",
  "full_name",
  "address",
  "phone",
  "phone_number",
  "national_number",
  "birth_date",
  "href",
]);

export const redactPayPalBody = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(redactPayPalBody);
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [
        key,
        REDACTED_KEYS.has(key) ? "[redacted]" : redactPayPalBody(inner),
      ])
    );
  }
  return value;
};

export const payPalCredentials = (
  settings: SettingsType
): PayPalCredentials => {
  const paypal = settings.settings?.paypal;
  const sandbox = isPayPalSandbox(settings);
  return {
    baseUrl: sandbox
      ? "https://api-m.sandbox.paypal.com"
      : "https://api-m.paypal.com",
    clientId: paypal?.clientId?.trim() ?? "",
    clientSecret: paypal?.clientSecret?.trim() ?? "",
    attributionId: paypal?.attributionId?.trim() ?? "",
    partnerMerchantId: paypal?.partnerMerchantId?.trim() ?? "",
    sandbox,
  };
};

let cachedToken:
  { key: string; accessToken: string; expiresAt: number } | undefined;

export const clearPayPalToken = () => {
  cachedToken = undefined;
};

const debugIdOf = (response: Response) =>
  response.headers.get("paypal-debug-id");

const accessToken = async (credentials: PayPalCredentials) => {
  const key = `${credentials.baseUrl} ${credentials.clientId}`;
  if (cachedToken?.key === key && cachedToken.expiresAt > Date.now()) {
    return cachedToken.accessToken;
  }
  const response = await fetch(`${credentials.baseUrl}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(
        `${credentials.clientId}:${credentials.clientSecret}`
      ).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "PayPal-Partner-Attribution-Id": credentials.attributionId,
    },
    body: "grant_type=client_credentials",
    signal: AbortSignal.timeout(PAYPAL_TIMEOUT_MS),
  });
  logger.info(
    `paypal: POST /v1/oauth2/token ${response.status} debug id ${debugIdOf(response)}`
  );
  const body = (await response.json().catch(() => null)) as {
    access_token?: string;
    expires_in?: number;
  } | null;
  if (!response.ok || !body?.access_token) {
    throw new PayPalError(response.status, debugIdOf(response), null);
  }
  cachedToken = {
    key,
    accessToken: body.access_token,
    expiresAt: Date.now() + ((body.expires_in ?? 0) - 60) * 1000,
  };
  return body.access_token;
};

export const payPalRequest = async <T>(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  body?: unknown
): Promise<{ body: T; credentials: PayPalCredentials }> => {
  const credentials = payPalCredentials(await getSiteSettings());
  const token = await accessToken(credentials);
  const response = await fetch(`${credentials.baseUrl}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "PayPal-Partner-Attribution-Id": credentials.attributionId,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(PAYPAL_TIMEOUT_MS),
  });
  const responseBody = await response.json().catch(() => null);
  const logged = (value: unknown) =>
    JSON.stringify(credentials.sandbox ? value : redactPayPalBody(value));
  const message = `paypal: ${method} ${path} ${response.status} debug id ${debugIdOf(response)} request ${logged(body ?? null)} response ${logged(responseBody)}`;
  if (!response.ok) {
    logger.error(message);
    throw new PayPalError(response.status, debugIdOf(response), responseBody);
  }
  logger.info(message);
  return { body: responseBody as T, credentials };
};
