import assert from "node:assert";

import * as dotenv from "dotenv";
dotenv.config();

import { afterEach, describe, it } from "mocha";
import request from "supertest";
import prisma from "@mirlo/prisma";

import { clearTables, createSiteSettings, createUser } from "../../utils";

const baseURL = `${process.env.API_DOMAIN}/v1/`;
const requestApp = request(baseURL);

describe("admin/settings", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  describe("GET", () => {
    it("should return 401 without auth", async () => {
      const response = await requestApp
        .get("admin/settings")
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 401);
    });

    it("should return 401 for non-admin user", async () => {
      const { accessToken } = await createUser({ email: "user@test.com" });

      const response = await requestApp
        .get("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 401);
    });

    it("should return keyConfigured: false when no stripe key is set", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({ platformPercent: 7 });

      const response = await requestApp
        .get("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.result.settings.stripe?.keyConfigured, false);
      assert.equal(response.body.result.settings.stripe?.key, undefined);
    });

    it("should return the stored sender and add no empty one", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      const row = await createSiteSettings({ platformPercent: 7 });
      const get = () =>
        requestApp
          .get("admin/settings")
          .set("Cookie", [`jwt=${accessToken}`])
          .set("Accept", "application/json");

      assert.equal((await get()).body.result.settings.emailProvider, undefined);

      await prisma.settings.update({
        where: { id: row.id },
        data: {
          settings: {
            platformPercent: 7,
            emailProvider: { fromEmail: " hello@nightjar.test " },
          },
        },
      });

      assert.equal(
        (await get()).body.result.settings.emailProvider.fromEmail,
        "hello@nightjar.test"
      );
    });

    it("should return keyConfigured: true and no raw key when a stripe key is set", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({
        platformPercent: 7,
        stripe: { key: "sk_test_secret" },
      });

      const response = await requestApp
        .get("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.result.settings.stripe.keyConfigured, true);
      assert.equal(response.body.result.settings.stripe.key, undefined);
      assert.equal(response.body.result.stripe, undefined);
    });

    it("should mask the Turnstile secret and say whether one is saved", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({
        platformPercent: 7,
        cloudflareTurnstileSecret: "turnstile-secret",
      });

      const response = await requestApp
        .get("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      const { settings } = response.body.result;
      assert.equal(settings.cloudflareTurnstileSecret, undefined);
      assert.equal(settings.cloudflareTurnstileSecretConfigured, true);
      assert.ok(!JSON.stringify(response.body).includes("turnstile-secret"));
    });

    it("should mask email provider secrets and the instance private key", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({
        platformPercent: 7,
        emailProvider: {
          provider: "smtp",
          sendgrid: { apiKey: "sendgrid-secret" },
          mailgun: { apiKey: "mailgun-secret", domain: "mg.example.com" },
          postmark: { apiKey: "postmark-secret" },
          smtp: { host: "smtp.example.com", password: "smtp-secret" },
        },
      });
      await prisma.settings.updateMany({
        data: { privateKey: "instance-private-key" },
      });

      const response = await requestApp
        .get("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`]);

      assert.equal(response.statusCode, 200);
      for (const secret of [
        "sendgrid-secret",
        "mailgun-secret",
        "postmark-secret",
        "smtp-secret",
        "instance-private-key",
      ]) {
        assert.ok(!response.text.includes(secret), secret);
      }
      const { emailProvider } = response.body.result.settings;
      assert.equal(emailProvider.sendgrid.apiKeyConfigured, true);
      assert.equal(emailProvider.mailgun.domain, "mg.example.com");
      assert.equal(emailProvider.smtp.host, "smtp.example.com");
      assert.equal(emailProvider.smtp.passwordConfigured, true);
    });

    it("should keep saved email provider secrets when blank ones are submitted", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({
        platformPercent: 7,
        emailProvider: {
          provider: "smtp",
          sendgrid: { apiKey: "sendgrid-secret" },
          smtp: { host: "smtp.example.com", password: "smtp-secret" },
        },
      });

      const response = await requestApp
        .post("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .send({
          settings: {
            platformPercent: 7,
            emailProvider: {
              provider: "smtp",
              sendgrid: { apiKey: "", apiKeyConfigured: true },
              smtp: {
                host: "smtp2.example.com",
                password: "",
                passwordConfigured: true,
              },
            },
          },
        });

      assert.equal(response.statusCode, 200);
      const row = await prisma.settings.findFirst();
      const emailProvider = (row?.settings as Record<string, any>)
        .emailProvider;
      assert.equal(emailProvider.sendgrid.apiKey, "sendgrid-secret");
      assert.equal(emailProvider.smtp.password, "smtp-secret");
      assert.equal(emailProvider.smtp.host, "smtp2.example.com");
      assert.equal(emailProvider.smtp.passwordConfigured, undefined);
      assert.ok(!response.text.includes("smtp-secret"));
    });

    it("should replace an email provider secret when a new one is submitted", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({
        platformPercent: 7,
        emailProvider: {
          provider: "postmark",
          postmark: { apiKey: "old-key" },
        },
      });

      await requestApp
        .post("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .send({
          settings: {
            platformPercent: 7,
            emailProvider: {
              provider: "postmark",
              postmark: { apiKey: "new-key" },
            },
          },
        });

      const row = await prisma.settings.findFirst();
      assert.equal(
        (row?.settings as Record<string, any>).emailProvider.postmark.apiKey,
        "new-key"
      );
    });

    it("should mask the PayPal secret and say whether one is saved", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({
        platformPercent: 7,
        paypal: { clientId: "client-id", clientSecret: "paypal-secret" },
      });

      const response = await requestApp
        .get("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      const { paypal } = response.body.result.settings;
      assert.equal(paypal.clientId, "client-id");
      assert.equal(paypal.clientSecret, undefined);
      assert.equal(paypal.clientSecretConfigured, true);
      assert.ok(!JSON.stringify(response.body).includes("paypal-secret"));
    });

    it("should keep the saved PayPal secret when a blank one is submitted", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({
        platformPercent: 7,
        paypal: { clientId: "old-id", clientSecret: "paypal-secret" },
      });

      const response = await requestApp
        .post("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({
          settings: {
            platformPercent: 7,
            paypal: { enabled: true, clientId: "new-id", clientSecret: " " },
          },
        });

      assert.equal(response.statusCode, 200);
      const row = await prisma.settings.findFirst();
      assert.deepEqual((row?.settings as Record<string, unknown>).paypal, {
        enabled: true,
        clientId: "new-id",
        clientSecret: "paypal-secret",
      });
    });

    it("should keep the saved Turnstile secret when a blank one is submitted", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({
        platformPercent: 7,
        cloudflareTurnstileSecret: "turnstile-secret",
      });

      const response = await requestApp
        .post("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({
          settings: { platformPercent: 7, cloudflareTurnstileSecret: "" },
        });

      assert.equal(response.statusCode, 200);
      const row = await prisma.settings.findFirst();
      assert.equal(
        (row?.settings as Record<string, unknown>).cloudflareTurnstileSecret,
        "turnstile-secret"
      );
    });

    it("should report whether the saved stripe key is a test or a live key", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({
        platformPercent: 7,
        stripe: { key: "sk_live_secret" },
      });

      const response = await requestApp
        .get("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.result.settings.stripe.keyMode, "live");
    });

    it("should mask the webhook signing secret", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({
        platformPercent: 7,
        stripe: { webhookConnectSigningSecret: "whsec_secret" },
      });

      const response = await requestApp
        .get("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      const { stripe } = response.body.result.settings;
      assert.equal(stripe.webhookSecretConfigured, true);
      assert.equal(stripe.webhookConnectSigningSecret, undefined);
      assert.ok(!JSON.stringify(response.body).includes("whsec_secret"));
    });
  });

  describe("POST", () => {
    it("should return 401 without auth", async () => {
      const response = await requestApp
        .post("admin/settings")
        .send({ settings: { platformPercent: 7 } })
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 401);
    });

    it("should save a new stripe key", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });

      const response = await requestApp
        .post("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({
          settings: {
            platformPercent: 7,
            stripe: { key: "sk_test_new_key" },
          },
        });

      assert.equal(response.statusCode, 200);

      const row = await prisma.settings.findFirst();
      const stripe = (row?.settings as Record<string, unknown>)
        ?.stripe as Record<string, unknown>;
      assert.equal(stripe?.key, "sk_test_new_key");
    });

    it("should not expose the raw key in the POST response", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });

      const response = await requestApp
        .post("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({
          settings: {
            platformPercent: 7,
            stripe: { key: "sk_test_secret" },
          },
        });

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.result.settings.stripe.key, undefined);
      assert.equal(response.body.result.settings.stripe.keyConfigured, true);
    });

    it("should preserve the existing stripe key when blank key is submitted", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({
        platformPercent: 7,
        stripe: { key: "sk_test_existing" },
      });

      const response = await requestApp
        .post("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({
          settings: {
            platformPercent: 10,
            stripe: { key: "" },
          },
        });

      assert.equal(response.statusCode, 200);

      const row = await prisma.settings.findFirst();
      const stripe = (row?.settings as Record<string, unknown>)
        ?.stripe as Record<string, unknown>;
      assert.equal(stripe?.key, "sk_test_existing");
    });

    it("should preserve the existing stripe key when a whitespace-only key is submitted", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({
        platformPercent: 7,
        stripe: { key: "sk_test_existing" },
      });

      const response = await requestApp
        .post("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({
          settings: {
            platformPercent: 10,
            stripe: { key: "   " },
          },
        });

      assert.equal(response.statusCode, 200);

      const row = await prisma.settings.findFirst();
      const stripe = (row?.settings as Record<string, unknown>)
        ?.stripe as Record<string, unknown>;
      assert.equal(stripe?.key, "sk_test_existing");
    });

    it("should preserve the existing webhook secret when a blank one is submitted", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({
        platformPercent: 7,
        stripe: { webhookConnectSigningSecret: "whsec_existing" },
      });

      const response = await requestApp
        .post("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({
          settings: {
            platformPercent: 10,
            stripe: { webhookConnectSigningSecret: "" },
          },
        });

      assert.equal(response.statusCode, 200);

      const row = await prisma.settings.findFirst();
      const stripe = (row?.settings as Record<string, unknown>)
        ?.stripe as Record<string, unknown>;
      assert.equal(stripe?.webhookConnectSigningSecret, "whsec_existing");
    });

    it("should keep the stored webhook endpoint id whatever the request sends", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({
        platformPercent: 7,
        stripe: { webhookEndpointId: "we_current" },
      });

      const response = await requestApp
        .post("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({
          settings: {
            platformPercent: 7,
            stripe: { webhookEndpointId: "we_stale" },
          },
        });

      assert.equal(response.statusCode, 200);

      const row = await prisma.settings.findFirst();
      const stripe = (row?.settings as Record<string, unknown>)
        ?.stripe as Record<string, unknown>;
      assert.equal(stripe?.webhookEndpointId, "we_current");
    });

    it("should keep the stored settings keys the request does not send", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({
        platformPercent: 7,
        instanceCustomization: { title: "Nightjar Records" },
        someFutureKey: { nested: true },
      });

      const response = await requestApp
        .post("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({
          settings: {
            platformPercent: 10,
            instanceCustomization: { title: "Nightjar" },
          },
        });

      assert.equal(response.statusCode, 200);

      const row = await prisma.settings.findFirst();
      const stored = row?.settings as Record<string, unknown>;
      assert.equal(stored.platformPercent, 10);
      assert.deepEqual(stored.instanceCustomization, { title: "Nightjar" });
      assert.deepEqual(stored.someFutureKey, { nested: true });
    });

    it("should keep the stored instance customization keys a stale form does not send", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({
        platformPercent: 7,
        instanceCustomization: { title: "Nightjar Records", tintLogo: true },
      });

      const response = await requestApp
        .post("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({
          settings: {
            platformPercent: 7,
            instanceCustomization: { title: "Nightjar" },
          },
        });

      assert.equal(response.statusCode, 200);
      const row = await prisma.settings.findFirst();
      const stored = row?.settings as Record<string, any>;
      assert.deepEqual(stored.instanceCustomization, {
        title: "Nightjar",
        tintLogo: true,
      });
    });

    it("should keep the stripe keys, featured artists and defcon level a partial request does not send", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      const { id } = await createSiteSettings({
        platformPercent: 7,
        stripe: {
          key: "sk_test_secret",
          publishableKey: "pk_test_public",
          webhookEndpointId: "we_123",
        },
        featuredArtistIds: [3, 5],
      });
      await prisma.settings.update({ where: { id }, data: { defconLevel: 2 } });

      const response = await requestApp
        .post("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({ settings: { platformPercent: 10, stripe: { key: "" } } });

      assert.equal(response.statusCode, 200);

      const row = await prisma.settings.findFirst();
      const stored = row?.settings as Record<string, any>;
      assert.equal(stored.platformPercent, 10);
      assert.deepEqual(stored.stripe, {
        key: "sk_test_secret",
        publishableKey: "pk_test_public",
        webhookEndpointId: "we_123",
      });
      assert.deepEqual(stored.featuredArtistIds, [3, 5]);
      assert.equal(row?.defconLevel, 2);
    });

    it("should trim the instance name before storing it", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({ platformPercent: 7 });

      const response = await requestApp
        .post("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({
          settings: {
            platformPercent: 7,
            instanceCustomization: { title: "  Nightjar  ", artistId: "4" },
          },
        });

      assert.equal(response.statusCode, 200);
      assert.equal(
        response.body.result.settings.instanceCustomization.title,
        "Nightjar"
      );

      const row = await prisma.settings.findFirst();
      const stored = row?.settings as Record<string, any>;
      assert.deepEqual(stored.instanceCustomization, {
        title: "Nightjar",
        artistId: "4",
      });
    });

    it("should refuse to remove the instance name once it is set", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({
        platformPercent: 7,
        instanceCustomization: { title: "Nightjar Records" },
      });

      const response = await requestApp
        .post("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({
          settings: {
            platformPercent: 10,
            instanceCustomization: { title: "  " },
          },
        });

      assert.equal(response.statusCode, 400);

      const row = await prisma.settings.findFirst();
      const stored = row?.settings as Record<string, any>;
      assert.equal(stored.instanceCustomization.title, "Nightjar Records");
      assert.equal(stored.platformPercent, 7);
    });

    it("should refuse a null instanceCustomization once the instance is named", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({
        platformPercent: 7,
        instanceCustomization: { title: "Nightjar Records" },
      });

      const response = await requestApp
        .post("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({
          settings: { platformPercent: 10, instanceCustomization: null },
        });

      assert.equal(response.statusCode, 400);

      const row = await prisma.settings.findFirst();
      const stored = row?.settings as Record<string, any>;
      assert.equal(stored.instanceCustomization.title, "Nightjar Records");
    });

    it("should reject an instance name that is not a string", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({ platformPercent: 7 });

      const response = await requestApp
        .post("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({
          settings: {
            platformPercent: 10,
            instanceCustomization: { title: 42 },
          },
        });

      assert.equal(response.statusCode, 400);
    });

    it("should store the default currency in lowercase and reject non-codes", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({ platformPercent: 7 });
      const post = (defaultCurrency: unknown) =>
        requestApp
          .post("admin/settings")
          .set("Cookie", [`jwt=${accessToken}`])
          .set("Accept", "application/json")
          .send({ settings: { platformPercent: 7, defaultCurrency } });

      assert.equal((await post(" EUR ")).statusCode, 200);
      const row = await prisma.settings.findFirst();
      assert.equal(
        (row?.settings as { defaultCurrency?: string }).defaultCurrency,
        "eur"
      );

      assert.equal((await post("euro")).statusCode, 400);
      assert.equal((await post(42)).statusCode, 400);
    });

    it("should trim the splash screen texts before storing them", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({ platformPercent: 7 });

      const response = await requestApp
        .post("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({
          settings: {
            platformPercent: 7,
            instanceCustomization: {
              title: "Nightjar",
              showCustomSplash: true,
              splashTitle: "  Hello  ",
              splashSubtitle: "  [About](/about)  ",
            },
          },
        });

      assert.equal(response.statusCode, 200);
      const row = await prisma.settings.findFirst();
      const stored = row?.settings as Record<string, any>;
      assert.equal(stored.instanceCustomization.showCustomSplash, true);
      assert.equal(stored.instanceCustomization.splashTitle, "Hello");
      assert.equal(
        stored.instanceCustomization.splashSubtitle,
        "[About](/about)"
      );
    });

    it("should reject splash screen texts that are not strings", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({ platformPercent: 7 });

      const response = await requestApp
        .post("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({
          settings: {
            platformPercent: 7,
            instanceCustomization: { title: "Nightjar", splashTitle: 42 },
          },
        });

      assert.equal(response.statusCode, 400);
    });

    it("should trim the support message before storing it", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({ platformPercent: 7 });

      const response = await requestApp
        .post("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({
          settings: {
            platformPercent: 7,
            instanceCustomization: {
              title: "Nightjar",
              supportMessage: "  Please help us.\nThank you.  ",
            },
          },
        });

      assert.equal(response.statusCode, 200);
      const row = await prisma.settings.findFirst();
      const stored = row?.settings as Record<string, any>;
      assert.equal(
        stored.instanceCustomization.supportMessage,
        "Please help us.\nThank you."
      );
    });

    for (const [label, supportMessage] of [
      ["is not a string", 42],
      ["is too long", "a".repeat(1001)],
    ] as const) {
      it(`should reject a support message that ${label}`, async () => {
        const { accessToken } = await createUser({
          email: "admin@test.com",
          isAdmin: true,
        });
        await createSiteSettings({ platformPercent: 7 });

        const response = await requestApp
          .post("admin/settings")
          .set("Cookie", [`jwt=${accessToken}`])
          .set("Accept", "application/json")
          .send({
            settings: {
              platformPercent: 7,
              instanceCustomization: { title: "Nightjar", supportMessage },
            },
          });

        assert.equal(response.statusCode, 400);
      });
    }

    it("should trim policy notifications and keep them when a request leaves them out", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({ platformPercent: 7 });

      const save = (settings: Record<string, unknown>) =>
        requestApp
          .post("admin/settings")
          .set("Cookie", [`jwt=${accessToken}`])
          .set("Accept", "application/json")
          .send({ settings: { platformPercent: 7, ...settings } });

      const response = await save({
        policyNotifications: [
          { name: "  AI violation ", text: " Your account was disabled.\n " },
        ],
      });
      assert.equal(response.statusCode, 200);

      await save({ defaultCurrency: "eur" });

      const row = await prisma.settings.findFirst();
      const stored = row?.settings as { policyNotifications?: unknown };
      assert.deepEqual(stored.policyNotifications, [
        { name: "AI violation", text: "Your account was disabled." },
      ]);
    });

    for (const [label, policyNotifications] of [
      ["is not a list", "AI violation"],
      ["has a blank name", [{ name: " ", text: "Disabled." }]],
      ["has no text", [{ name: "AI violation" }]],
    ] as const) {
      it(`should reject policy notifications that ${label}`, async () => {
        const { accessToken } = await createUser({
          email: "admin@test.com",
          isAdmin: true,
        });
        await createSiteSettings({ platformPercent: 7 });

        const response = await requestApp
          .post("admin/settings")
          .set("Cookie", [`jwt=${accessToken}`])
          .set("Accept", "application/json")
          .send({ settings: { platformPercent: 7, policyNotifications } });

        assert.equal(response.statusCode, 400);
      });
    }

    it("should reject a custom splash setting that is not a boolean", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({ platformPercent: 7 });

      const response = await requestApp
        .post("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({
          settings: {
            platformPercent: 7,
            instanceCustomization: {
              title: "Nightjar",
              showCustomSplash: "true",
            },
          },
        });

      assert.equal(response.statusCode, 400);
    });

    it("should reject a splash title that is too long", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({ platformPercent: 7 });

      const response = await requestApp
        .post("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({
          settings: {
            platformPercent: 7,
            instanceCustomization: {
              title: "Nightjar",
              splashTitle: "a".repeat(201),
            },
          },
        });

      assert.equal(response.statusCode, 400);
    });

    it("should reject an unknown splash text position", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({ platformPercent: 7 });

      const response = await requestApp
        .post("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({
          settings: {
            platformPercent: 7,
            instanceCustomization: {
              title: "Nightjar",
              splashTextPosition: "top",
            },
          },
        });

      assert.equal(response.statusCode, 400);
    });

    it("should trim the contact email before storing it", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({ platformPercent: 7 });

      const response = await requestApp
        .post("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({
          settings: {
            platformPercent: 7,
            instanceCustomization: {
              title: "Nightjar",
              contactEmail: "  help@nightjar.test ",
            },
          },
        });

      assert.equal(response.statusCode, 200);
      const row = await prisma.settings.findFirst();
      const stored = row?.settings as Record<string, any>;
      assert.equal(
        stored.instanceCustomization.contactEmail,
        "help@nightjar.test"
      );
    });

    it("should accept an empty contact email while none is set", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({ platformPercent: 7 });

      const response = await requestApp
        .post("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({
          settings: {
            platformPercent: 7,
            instanceCustomization: { title: "Nightjar", contactEmail: "" },
          },
        });

      assert.equal(response.statusCode, 200);
    });

    it("should refuse to remove the contact email once it is set", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({
        platformPercent: 7,
        instanceCustomization: {
          title: "Nightjar",
          contactEmail: "help@nightjar.test",
        },
      });

      for (const instanceCustomization of [
        { title: "Nightjar", contactEmail: " " },
        { title: "Nightjar" },
      ]) {
        const response = await requestApp
          .post("admin/settings")
          .set("Cookie", [`jwt=${accessToken}`])
          .set("Accept", "application/json")
          .send({ settings: { platformPercent: 7, instanceCustomization } });

        assert.equal(response.statusCode, 400);
      }

      const row = await prisma.settings.findFirst();
      const stored = row?.settings as Record<string, any>;
      assert.equal(
        stored.instanceCustomization.contactEmail,
        "help@nightjar.test"
      );
    });

    it("should reject a contact email that is not an email address", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({
        platformPercent: 7,
        instanceCustomization: {
          title: "Nightjar",
          contactEmail: "help@nightjar.test",
        },
      });

      for (const contactEmail of ["not an email", 42]) {
        const response = await requestApp
          .post("admin/settings")
          .set("Cookie", [`jwt=${accessToken}`])
          .set("Accept", "application/json")
          .send({
            settings: {
              platformPercent: 7,
              instanceCustomization: { title: "Nightjar", contactEmail },
            },
          });

        assert.equal(response.statusCode, 400);
      }

      const row = await prisma.settings.findFirst();
      const stored = row?.settings as Record<string, any>;
      assert.equal(
        stored.instanceCustomization.contactEmail,
        "help@nightjar.test"
      );
    });

    it("should keep the support email optional but valid", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({
        platformPercent: 7,
        instanceCustomization: {
          title: "Nightjar",
          contactEmail: "hello@nightjar.test",
          supportEmail: "help@nightjar.test",
        },
      });
      const post = (supportEmail: string) =>
        requestApp
          .post("admin/settings")
          .set("Cookie", [`jwt=${accessToken}`])
          .set("Accept", "application/json")
          .send({
            settings: {
              platformPercent: 7,
              instanceCustomization: {
                title: "Nightjar",
                contactEmail: "hello@nightjar.test",
                supportEmail,
              },
            },
          });

      assert.equal((await post("not an email")).statusCode, 400);
      assert.equal((await post("")).statusCode, 200);

      const row = await prisma.settings.findFirst();
      const stored = row?.settings as Record<string, any>;
      assert.equal(stored.instanceCustomization.supportEmail, "");
    });

    it("ignores bucketNames, which is set with S3_BUCKET_PREFIX", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await prisma.settings.create({
        data: {
          settings: { platformPercent: 7 },
          bucketNames: { prefix: "keep-" },
        },
      });

      const response = await requestApp
        .post("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({
          bucketNames: { prefix: "foo-" },
          settings: { platformPercent: 7 },
        });

      assert.equal(response.statusCode, 200);
      const row = await prisma.settings.findFirst();
      assert.deepEqual(row?.bucketNames, { prefix: "keep-" });
    });

    it("should save trust level names", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });

      const response = await requestApp
        .post("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({
          settings: {
            platformPercent: 7,
            trustLevelNames: ["Newcomer", "Member", "Regular", "Veteran"],
          },
        });

      assert.equal(response.statusCode, 200);

      const row = await prisma.settings.findFirst();
      assert.deepEqual(row?.settings.trustLevelNames, [
        "Newcomer",
        "Member",
        "Regular",
        "Veteran",
      ]);
    });

    it("should reject malformed trust level names", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({
        platformPercent: 7,
        trustLevelNames: ["Newcomer"],
      });

      const response = await requestApp
        .post("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({
          settings: {
            platformPercent: 7,
            trustLevelNames: { 0: "Newcomer" },
          },
        });

      assert.equal(response.statusCode, 400);

      const row = await prisma.settings.findFirst();
      assert.deepEqual(row?.settings.trustLevelNames, ["Newcomer"]);
    });

    it("saves the title and text fonts and clears them with null", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      const font = await prisma.font.create({
        data: { name: "Poster", category: "serif" },
      });
      const post = (body: object) =>
        requestApp
          .post("admin/settings")
          .set("Cookie", [`jwt=${accessToken}`])
          .set("Accept", "application/json")
          .send({ settings: { platformPercent: 7 }, ...body });

      const saved = await post({ headingFontId: font.id, bodyFontId: font.id });
      assert.equal(saved.statusCode, 200);
      assert.equal(saved.body.result.headingFontId, font.id);
      assert.equal(saved.body.result.headingFont, undefined);

      await post({});
      const kept = await prisma.settings.findFirst();
      assert.equal(kept?.headingFontId, font.id);

      await post({ headingFontId: null });
      const cleared = await prisma.settings.findFirst();
      assert.equal(cleared?.headingFontId, null);
      assert.equal(cleared?.bodyFontId, font.id);
    });

    it("refuses a font that does not exist", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });

      const response = await requestApp
        .post("admin/settings")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json")
        .send({
          settings: { platformPercent: 7 },
          headingFontId: "00000000-0000-4000-8000-000000000000",
        });

      assert.equal(response.statusCode, 400);
      assert.equal(response.body.error, "The chosen font does not exist.");
    });
  });
});
