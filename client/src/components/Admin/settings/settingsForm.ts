import { omit } from "lodash";

export interface FormSettings {
  platformPercent?: number;
  defaultCurrency?: string;
  cdnUrl?: string;
  terms?: string;
  privacyPolicy?: string;
  cookiePolicy?: string;
  contentPolicy?: string;
  policyNotifications?: PolicyNotification[];
  instanceCustomization?: SettingsFromAPI["settings"]["instanceCustomization"];
  stripe?: SettingsFromAPI["settings"]["stripe"];
  paypal?: SettingsFromAPI["settings"]["paypal"];
  isClosedToPublicArtistSignup?: boolean;
  showQueueDashboard?: boolean;
  emailProvider?: SettingsFromAPI["settings"]["emailProvider"];
  cloudflareTurnstileSecret?: string;
  cloudflareTurnstileSecretConfigured?: boolean;
  cloudflareTurnstileSiteKey?: string;
  defconLevel?: number;
  trustLevelNames?: string[];
  pendingLogo?: File | null;
  pendingMobileLogo?: File | null;
  pendingFavicon?: File | null;
  pendingSplashImage?: File | null;
  headingFontId?: string;
  bodyFontId?: string;
}

export const FONT_ROLE_FIELDS = {
  heading: "headingFontId",
  body: "bodyFontId",
} as const;

export type FontRole = keyof typeof FONT_ROLE_FIELDS;

export const LOGO_FIELDS = {
  main: {
    name: "pendingLogo",
    savedKey: "logo",
    id: "instance-logo",
    labelKey: "instanceLogo",
    hintKey: "instanceLogoHint",
    uploadKey: "uploadInstanceLogo",
    replaceKey: "replaceInstanceLogo",
    removeKey: "removeInstanceLogo",
    savedCaptionKey: "instanceLogoSavedCaption",
    pendingCaptionKey: "instanceLogoPendingCaption",
  },
  mobile: {
    name: "pendingMobileLogo",
    savedKey: "mobileLogo",
    id: "instance-mobile-logo",
    labelKey: "instanceMobileLogo",
    hintKey: "instanceMobileLogoHint",
    uploadKey: "uploadInstanceMobileLogo",
    replaceKey: "replaceInstanceMobileLogo",
    removeKey: undefined,
    savedCaptionKey: "instanceMobileLogoSavedCaption",
    pendingCaptionKey: "instanceMobileLogoPendingCaption",
  },
  favicon: {
    name: "pendingFavicon",
    savedKey: "favicon",
    id: "instance-favicon",
    labelKey: "instanceFavicon",
    hintKey: "instanceFaviconHint",
    uploadKey: "uploadInstanceFavicon",
    replaceKey: "replaceInstanceFavicon",
    removeKey: "removeInstanceFavicon",
    savedCaptionKey: "instanceFaviconSavedCaption",
    pendingCaptionKey: "instanceFaviconPendingCaption",
  },
} as const;

export type LogoKind = keyof typeof LOGO_FIELDS;

export const SPLASH_IMAGE_JOB_KEY = "splashImage";

export const SETTINGS_SECTIONS = [
  { id: "settings-identity", labelKey: "sectionIdentity" },
  { id: "settings-fonts", labelKey: "sectionFonts" },
  { id: "settings-general", labelKey: "sectionGeneral" },
  { id: "settings-platform-policy", labelKey: "sectionPlatformPolicy" },
  { id: "settings-featured-artists", labelKey: "sectionFeaturedArtists" },
  { id: "settings-stripe", labelKey: "sectionStripe" },
  { id: "settings-paypal", labelKey: "sectionPayPal" },
  { id: "settings-email", labelKey: "sectionEmail" },
  { id: "settings-policies", labelKey: "sectionPolicies" },
  { id: "settings-trust-levels", labelKey: "sectionTrustLevels" },
  { id: "settings-security", labelKey: "sectionSecurity" },
] as const;

const paypalToForm = (
  settings: Partial<SettingsFromAPI>
): FormSettings["paypal"] => {
  const paypal = settings.settings?.paypal;
  return {
    ...paypal,
    enabled: paypal?.enabled ?? false,
    sandbox: paypal?.sandbox ?? true,
    clientId: paypal?.clientId ?? "",
    clientSecret: "",
    partnerMerchantId: paypal?.partnerMerchantId ?? "",
    attributionId: paypal?.attributionId ?? "",
  };
};

const policyNotificationsToForm = (settings: Partial<SettingsFromAPI>) =>
  settings.settings?.policyNotifications ?? [];

export const settingsToForm = (
  settings: Partial<SettingsFromAPI>,
  trustLevelNames: string[]
): FormSettings => ({
  isClosedToPublicArtistSignup: settings.isClosedToPublicArtistSignup ?? false,
  showQueueDashboard: settings.showQueueDashboard ?? false,
  platformPercent: settings.settings?.platformPercent,
  defaultCurrency: settings.settings?.defaultCurrency ?? "usd",
  cdnUrl: settings.cdnUrl ?? "",
  headingFontId: settings.headingFontId ?? "",
  bodyFontId: settings.bodyFontId ?? "",
  instanceCustomization: {
    ...settings.settings?.instanceCustomization,
    title: settings.settings?.instanceCustomization?.title ?? "",
    colors: {
      button: "#be3455",
      buttonText: "#ffffff",
      background: "#ffffff",
      text: "#000000",
      ...settings.settings?.instanceCustomization?.colors,
    },
  },
  stripe: {
    ...settings.settings?.stripe,
    key: "",
    publishableKey: settings.settings?.stripe?.publishableKey ?? "",
    webhookConnectSigningSecret: "",
  },
  paypal: paypalToForm(settings),
  emailProvider: {
    ...settings.settings?.emailProvider,
    fromEmail: settings.settings?.emailProvider?.fromEmail ?? "",
  },
  cloudflareTurnstileSecret: "",
  cloudflareTurnstileSecretConfigured:
    settings.settings?.cloudflareTurnstileSecretConfigured,
  cloudflareTurnstileSiteKey:
    settings.settings?.cloudflareTurnstileSiteKey ?? "",
  terms: settings.terms ?? "",
  privacyPolicy: settings.privacyPolicy ?? "",
  cookiePolicy: settings.cookiePolicy ?? "",
  contentPolicy: settings.contentPolicy ?? "",
  policyNotifications: policyNotificationsToForm(settings),
  defconLevel: settings.defconLevel ?? 0,
  trustLevelNames: trustLevelNames.map(
    (defaultName, level) =>
      settings.settings?.trustLevelNames?.[level]?.trim() || defaultName
  ),
});

const fontIdPayload = (
  data: Partial<FormSettings>,
  field: (typeof FONT_ROLE_FIELDS)[FontRole]
) => (data[field] === undefined ? undefined : data[field] || null);

export const formToSettingsPayload = (
  data: Partial<FormSettings>,
  featuredArtistIds: number[]
) => ({
  settings: {
    platformPercent: data.platformPercent,
    defaultCurrency: data.defaultCurrency,
    instanceCustomization: {
      ...data.instanceCustomization,
    },
    stripe: omit(data.stripe ?? {}, [
      "keyConfigured",
      "keyMode",
      "webhookSecretConfigured",
    ]),
    paypal: omit(data.paypal ?? {}, ["clientSecretConfigured"]),
    emailProvider: {
      ...data.emailProvider,
    },
    cloudflareTurnstileSecret: data.cloudflareTurnstileSecret,
    cloudflareTurnstileSiteKey: data.cloudflareTurnstileSiteKey,
    featuredArtistIds,
    trustLevelNames: data.trustLevelNames,
    policyNotifications: data.policyNotifications,
  },
  cdnUrl: data.cdnUrl,
  headingFontId: fontIdPayload(data, "headingFontId"),
  bodyFontId: fontIdPayload(data, "bodyFontId"),
  terms: data.terms,
  showQueueDashboard: data.showQueueDashboard,
  isClosedToPublicArtistSignup: data.isClosedToPublicArtistSignup,
  privacyPolicy: data.privacyPolicy,
  cookiePolicy: data.cookiePolicy,
  contentPolicy: data.contentPolicy,
  defconLevel: Number(data.defconLevel),
});
