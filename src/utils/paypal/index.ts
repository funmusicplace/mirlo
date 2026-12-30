import { SettingsType } from "../settings";

export type PublicPayPalSettings = {
  clientId: string;
  attributionId: string;
  sandbox: boolean;
};

const trimmed = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";

export const isPayPalConfigured = (settings: SettingsType): boolean => {
  const paypal = settings.settings?.paypal;
  return Boolean(
    trimmed(paypal?.clientId) &&
    trimmed(paypal?.clientSecret) &&
    trimmed(paypal?.partnerMerchantId) &&
    trimmed(paypal?.attributionId)
  );
};

export const isPayPalEnabled = (settings: SettingsType): boolean =>
  settings.settings?.paypal?.enabled === true && isPayPalConfigured(settings);

export const isPayPalSandbox = (settings: SettingsType): boolean =>
  settings.settings?.paypal?.sandbox !== false;

export const publicPayPalSettings = (
  settings: SettingsType
): PublicPayPalSettings | null =>
  isPayPalEnabled(settings)
    ? {
        clientId: trimmed(settings.settings?.paypal?.clientId),
        attributionId: trimmed(settings.settings?.paypal?.attributionId),
        sandbox: isPayPalSandbox(settings),
      }
    : null;

export const canUsePayPal = (
  settings: SettingsType,
  user: { isAdmin?: boolean | null; featureFlags?: string[] | null }
) =>
  isPayPalEnabled(settings) &&
  (!!user.isAdmin || !!user.featureFlags?.includes("paypal"));
