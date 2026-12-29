import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";
import { isEqual, union } from "lodash";

import { userAuthenticated, userHasPermission } from "../../../auth/passport";
import logger from "../../../logger";
import { isValidEmail } from "../../../utils/email";
import { AppError } from "../../../utils/error";
import { assertFontIdExists } from "../../../utils/font";
import { setCdnUrl } from "../../../utils/images";
import { clearPageCache } from "../../../utils/pageCache";
import { sendSecurityAlert } from "../../../utils/securityAlerts";
import {
  getSiteSettings,
  MAX_SUPPORT_MESSAGE_LENGTH,
  resolveFromEmail,
  SettingsType,
} from "../../../utils/settings";
import { validateSplashCustomization } from "../../../utils/splashScreen";
import { refreshStripeClient, stripeKeyMode } from "../../../utils/stripe";
import { isTrustLevelNames } from "../../../utils/trustLevel";

const comparable = (value: unknown) =>
  value === undefined ? null : JSON.parse(JSON.stringify(value));

const changedSettingsFields = (
  before: Record<string, unknown> & { settings: Record<string, unknown> },
  after: Record<string, unknown> & { settings: Record<string, unknown> }
) => [
  ...union(Object.keys(before.settings), Object.keys(after.settings))
    .filter(
      (key) =>
        !isEqual(
          comparable(before.settings[key]),
          comparable(after.settings[key])
        )
    )
    .map((key) => `settings.${key}`),
  ...Object.keys(after)
    .filter((key) => key !== "settings" && after[key] !== undefined)
    .filter((key) => !isEqual(comparable(before[key]), comparable(after[key]))),
];

export default function () {
  const operations = {
    GET: [userAuthenticated, userHasPermission("admin"), GET],
    POST: [userAuthenticated, userHasPermission("admin"), POST],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    try {
      const settings = await getSiteSettings();
      return res
        .status(200)
        .json({ result: maskSecrets(withResolvedSender(settings)) });
    } catch (e) {
      next(e);
    }
  }

  async function POST(req: Request, res: Response, next: NextFunction) {
    const {
      settings,
      terms,
      privacyPolicy,
      cookiePolicy,
      contentPolicy,
      defconLevel,
      isClosedToPublicArtistSignup,
      showQueueDashboard,
      cdnUrl,
      headingFontId,
      bodyFontId,
    } = req.body;
    try {
      await assertFontIdExists(headingFontId);
      await assertFontIdExists(bodyFontId);
      if (
        settings?.trustLevelNames !== undefined &&
        !isTrustLevelNames(settings.trustLevelNames)
      ) {
        throw new AppError({
          httpCode: 400,
          description: "Invalid trust level names",
        });
      }
      const incomingCurrency = settings?.defaultCurrency;
      if (
        incomingCurrency !== undefined &&
        (typeof incomingCurrency !== "string" ||
          !/^[a-z]{3}$/i.test(incomingCurrency.trim()))
      ) {
        throw new AppError({
          httpCode: 400,
          description: "The default currency must be a 3-letter currency code",
        });
      }
      let existingSettings = await prisma.settings.findFirst();
      if (!existingSettings) {
        existingSettings = await prisma.settings.create({
          data: {
            settings: {
              platformPercent: 7,
            },
          },
        });
      }
      const storedSettings =
        (existingSettings.settings as Record<string, unknown> | null) ?? {};
      const storedCustomization = storedSettings.instanceCustomization as
        { title?: string; contactEmail?: unknown } | undefined;
      const storedTitle = storedCustomization?.title?.trim();
      const hasStoredContactEmail =
        typeof storedCustomization?.contactEmail === "string" &&
        storedCustomization.contactEmail.trim() !== "";
      const incomingTitle = settings?.instanceCustomization?.title;
      if (incomingTitle !== undefined && typeof incomingTitle !== "string") {
        throw new AppError({
          httpCode: 400,
          description: "The instance name must be a string",
        });
      }
      if (
        storedTitle &&
        settings &&
        "instanceCustomization" in settings &&
        !incomingTitle?.trim()
      ) {
        throw new AppError({
          httpCode: 400,
          description: "The instance name cannot be removed",
        });
      }
      const incomingContactEmail =
        settings?.instanceCustomization?.contactEmail;
      const incomingSupportEmail =
        settings?.instanceCustomization?.supportEmail;
      for (const [label, value] of [
        ["contact", incomingContactEmail],
        ["support", incomingSupportEmail],
      ]) {
        if (
          value !== undefined &&
          (typeof value !== "string" ||
            (value.trim() !== "" && !isValidEmail(value.trim())))
        ) {
          throw new AppError({
            httpCode: 400,
            description: `The ${label} email is not a valid email address`,
          });
        }
      }
      validateSplashCustomization(settings?.instanceCustomization);
      const incomingSplashTitle = settings?.instanceCustomization?.splashTitle;
      const incomingSplashSubtitle =
        settings?.instanceCustomization?.splashSubtitle;
      const incomingSupportMessage =
        settings?.instanceCustomization?.supportMessage;
      if (
        incomingSupportMessage !== undefined &&
        (typeof incomingSupportMessage !== "string" ||
          incomingSupportMessage.trim().length > MAX_SUPPORT_MESSAGE_LENGTH)
      ) {
        throw new AppError({
          httpCode: 400,
          description: `The support message must be text of ${MAX_SUPPORT_MESSAGE_LENGTH} characters or fewer`,
        });
      }
      if (
        hasStoredContactEmail &&
        settings &&
        "instanceCustomization" in settings &&
        !incomingContactEmail?.trim()
      ) {
        throw new AppError({
          httpCode: 400,
          description: "The contact email cannot be removed",
        });
      }
      const existingStripe = storedSettings.stripe as
        Record<string, unknown> | undefined;
      const incomingStripeKey = (settings?.stripe?.key ?? "").trim();
      const incomingWebhookSecret = (
        settings?.stripe?.webhookConnectSigningSecret ?? ""
      ).trim();
      const incomingTurnstileSecret = (
        settings?.cloudflareTurnstileSecret ?? ""
      ).trim();
      const mergedSettings = {
        ...storedSettings,
        ...settings,
        ...(settings?.instanceCustomization && {
          instanceCustomization: {
            ...storedCustomization,
            ...settings.instanceCustomization,
            ...(typeof incomingTitle === "string" && {
              title: incomingTitle.trim(),
            }),
            ...(typeof incomingContactEmail === "string" && {
              contactEmail: incomingContactEmail.trim(),
            }),
            ...(typeof incomingSupportEmail === "string" && {
              supportEmail: incomingSupportEmail.trim(),
            }),
            ...(typeof incomingSplashTitle === "string" && {
              splashTitle: incomingSplashTitle.trim(),
            }),
            ...(typeof incomingSplashSubtitle === "string" && {
              splashSubtitle: incomingSplashSubtitle.trim(),
            }),
            ...(typeof incomingSupportMessage === "string" && {
              supportMessage: incomingSupportMessage.trim(),
            }),
          },
        }),
        ...(typeof incomingCurrency === "string" && {
          defaultCurrency: incomingCurrency.trim().toLowerCase(),
        }),
        stripe: {
          ...existingStripe,
          ...(settings?.stripe ?? {}),
          key: incomingStripeKey || existingStripe?.key,
          webhookConnectSigningSecret:
            incomingWebhookSecret ||
            existingStripe?.webhookConnectSigningSecret,
          webhookEndpointId: existingStripe?.webhookEndpointId,
        },
        paypal: mergePayPal(settings, storedSettings),
        policyNotifications: mergePolicyNotifications(settings, storedSettings),
        cloudflareTurnstileSecret:
          incomingTurnstileSecret || storedSettings.cloudflareTurnstileSecret,
        emailProvider: mergeEmailProvider(
          settings?.emailProvider,
          storedSettings.emailProvider as EmailProvider | undefined
        ),
      };
      await prisma.settings.update({
        data: {
          settings: mergedSettings,
          terms,
          privacyPolicy,
          isClosedToPublicArtistSignup,
          cookiePolicy,
          contentPolicy,
          ...(defconLevel !== undefined && {
            defconLevel: Number(defconLevel),
          }),
          showQueueDashboard,
          cdnUrl,
          headingFontId,
          bodyFontId,
        },
        where: {
          id: existingSettings.id,
        },
      });
      const changedFields = changedSettingsFields(
        { ...existingSettings, settings: storedSettings },
        {
          settings: mergedSettings,
          terms,
          privacyPolicy,
          cookiePolicy,
          contentPolicy,
          isClosedToPublicArtistSignup,
          showQueueDashboard,
          cdnUrl,
          headingFontId,
          bodyFontId,
          defconLevel:
            defconLevel === undefined ? undefined : Number(defconLevel),
        }
      );
      if (changedFields.length > 0) {
        await sendSecurityAlert(req, "settingsChanged", {
          fields: changedFields.join(", "),
        });
      }
      setCdnUrl(cdnUrl ?? undefined);
      await refreshStripeClient();
      clearPageCache();
      const refreshedSettings = await getSiteSettings();
      return res
        .status(200)
        .json({ result: maskSecrets(withResolvedSender(refreshedSettings)) });
    } catch (e) {
      next(e);
    }
  }

  return operations;
}

function withResolvedSender(settings: SettingsType): SettingsType {
  const fromEmail = resolveFromEmail(settings);
  if (!settings.settings || !fromEmail) {
    return settings;
  }
  return {
    ...settings,
    settings: {
      ...settings.settings,
      emailProvider: {
        ...settings.settings.emailProvider,
        fromEmail,
      },
    },
  };
}

type PayPalJson = Record<string, unknown> & { clientSecret?: unknown };

type PolicyNotification = { name: string; text: string };

const isPolicyNotifications = (value: unknown): value is PolicyNotification[] =>
  Array.isArray(value) &&
  value.every(
    (notification) =>
      typeof notification?.name === "string" &&
      typeof notification?.text === "string" &&
      notification.name.trim() !== "" &&
      notification.text.trim() !== ""
  );

const mergePolicyNotifications = (
  incomingSettings: { policyNotifications?: unknown } | undefined,
  storedSettings: Record<string, unknown>
) => {
  const incoming = incomingSettings?.policyNotifications;
  if (incoming === undefined) {
    return storedSettings.policyNotifications;
  }
  if (!isPolicyNotifications(incoming)) {
    throw new AppError({
      httpCode: 400,
      description: "Each policy notification needs a name and a text",
    });
  }
  return incoming.map(({ name, text }) => ({
    name: name.trim(),
    text: text.trim(),
  }));
};

const mergePayPal = (
  incomingSettings: { paypal?: PayPalJson } | undefined,
  storedSettings: Record<string, unknown>
) => {
  const incoming = incomingSettings?.paypal;
  const stored = storedSettings.paypal as PayPalJson | undefined;
  if (!incoming) {
    return stored;
  }
  const secret =
    typeof incoming.clientSecret === "string"
      ? incoming.clientSecret.trim()
      : "";
  return {
    ...stored,
    ...incoming,
    clientSecret: secret || stored?.clientSecret,
  };
};

type EmailProvider = Record<string, Record<string, unknown> | undefined>;

const EMAIL_PROVIDER_SECRETS = [
  ["sendgrid", "apiKey"],
  ["mailgun", "apiKey"],
  ["postmark", "apiKey"],
  ["smtp", "password"],
] as const;

const maskEmailProvider = (emailProvider?: EmailProvider) => {
  if (!emailProvider) {
    return emailProvider;
  }
  const masked: EmailProvider = { ...emailProvider };
  for (const [provider, field] of EMAIL_PROVIDER_SECRETS) {
    const config = emailProvider[provider];
    if (config) {
      masked[provider] = {
        ...config,
        [field]: undefined,
        [`${field}Configured`]: !!config[field],
      };
    }
  }
  return masked;
};

const mergeEmailProvider = (
  incoming: EmailProvider | undefined,
  stored: EmailProvider | undefined
) => {
  if (!incoming) {
    return stored;
  }
  const merged: EmailProvider = { ...stored, ...incoming };
  for (const [provider, field] of EMAIL_PROVIDER_SECRETS) {
    if (!incoming[provider] && !stored?.[provider]) {
      continue;
    }
    const value = incoming[provider]?.[field];
    const config = { ...stored?.[provider], ...incoming[provider] };
    delete config[`${field}Configured`];
    merged[provider] = {
      ...config,
      [field]:
        (typeof value === "string" && value.trim()) ||
        stored?.[provider]?.[field],
    };
  }
  return merged;
};

function maskSecrets(settings: object) {
  const s = settings as Record<string, unknown>;
  const settingsJson = s.settings as Record<string, unknown> | null | undefined;
  const stripeJson = settingsJson?.stripe as
    Record<string, unknown> | null | undefined;
  const paypalJson = settingsJson?.paypal as
    Record<string, unknown> | null | undefined;
  const result = {
    ...s,
    stripe: undefined,
    paypal: undefined,
    cloudflareTurnstileSecret: undefined,
    emailProvider: undefined,
    privateKey: undefined,
    logo: undefined,
    mobileLogo: undefined,
    favicon: undefined,
    splashImage: undefined,
    headingFont: undefined,
    bodyFont: undefined,
    settings: settingsJson
      ? {
          ...settingsJson,
          stripe: {
            ...(stripeJson ?? {}),
            key: undefined,
            keyConfigured: !!stripeJson?.key,
            keyMode: stripeKeyMode(stripeJson ?? undefined),
            webhookConnectSigningSecret: undefined,
            webhookSecretConfigured: !!stripeJson?.webhookConnectSigningSecret,
          },
          paypal: paypalJson
            ? {
                ...paypalJson,
                clientSecret: undefined,
                clientSecretConfigured: !!paypalJson.clientSecret,
              }
            : paypalJson,
          cloudflareTurnstileSecret: undefined,
          cloudflareTurnstileSecretConfigured:
            !!settingsJson.cloudflareTurnstileSecret,
          emailProvider: maskEmailProvider(
            settingsJson.emailProvider as EmailProvider | undefined
          ),
        }
      : settingsJson,
  };
  return result;
}
