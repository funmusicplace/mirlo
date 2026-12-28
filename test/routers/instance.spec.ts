import assert from "node:assert";

import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";
import prisma from "@mirlo/prisma";

import { clearTables, createSiteSettings } from "../utils";

import { requestApp } from "./utils";

describe("instance", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  describe("GET", () => {
    it("returns the defaults when nothing is customised", async () => {
      const response = await requestApp
        .get("instance")
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.deepEqual(response.body.result, {
        name: "Mirlo",
        colors: {
          button: "#be3455",
          buttonText: "#ffffff",
          background: "#ffffff",
          text: "#000000",
        },
        showHeroOnHome: true,
        isClosedToPublicArtistSignup: false,
        subsonic: true,
        trustLevelNames: ["New", "Verified", "Regular", "Trusted"],
        languages: null,
        setupStage: "welcome",
        stripePublishableKey: null,
        paypal: null,
        turnstileSiteKey: null,
        contactEmail: null,
        supportEmail: null,
        logo: null,
        mobileLogo: null,
        favicon: null,
        tintLogo: false,
        showCustomSplash: false,
        splashImage: null,
        splashTitle: null,
        splashSubtitle: null,
        splashTextPosition: "center",
        supportMessage: null,
        defaultCurrency: "usd",
        fonts: { heading: null, body: null },
      });
    });

    it("returns the default currency the admin set", async () => {
      await createSiteSettings({ defaultCurrency: "EUR" });

      const response = await requestApp
        .get("instance")
        .set("Accept", "application/json");

      assert.equal(response.body.result.defaultCurrency, "eur");
    });

    it("returns the customised values and no secret", async () => {
      await createSiteSettings({
        instanceCustomization: {
          title: " Nightjar ",
          contactEmail: "hello@nightjar.test",
          supportEmail: "help@nightjar.test",
          purchaseEmail: "orders@nightjar.test",
          artistId: "7",
          showHeroOnHome: false,
          supportMessage: "  Please help us.  ",
          colors: { button: "#111111", text: "#222222" },
        },
        trustLevelNames: ["Newcomer"],
        stripe: {
          key: "sk_live_secret",
          publishableKey: " pk_live_public ",
          webhookConnectSigningSecret: "whsec",
        },
        emailProvider: { provider: "sendgrid", sendgrid: { apiKey: "SG.x" } },
        cloudflareTurnstileSecret: "0xsecret",
        cloudflareTurnstileSiteKey: " 0xpublic ",
      });

      const response = await requestApp
        .get("instance")
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      const { result } = response.body;
      assert.equal(result.name, "Nightjar");
      assert.equal(result.showHeroOnHome, false);
      assert.equal(result.supportMessage, "Please help us.");
      assert.deepEqual(result.colors, {
        button: "#111111",
        buttonText: "#ffffff",
        background: "#ffffff",
        text: "#222222",
      });
      assert.deepEqual(result.trustLevelNames, [
        "Newcomer",
        "Verified",
        "Regular",
        "Trusted",
      ]);
      assert.deepEqual(Object.keys(result).sort(), [
        "colors",
        "contactEmail",
        "defaultCurrency",
        "favicon",
        "fonts",
        "isClosedToPublicArtistSignup",
        "languages",
        "logo",
        "mobileLogo",
        "name",
        "paypal",
        "setupStage",
        "showCustomSplash",
        "showHeroOnHome",
        "splashImage",
        "splashSubtitle",
        "splashTextPosition",
        "splashTitle",
        "stripePublishableKey",
        "subsonic",
        "supportEmail",
        "supportMessage",
        "tintLogo",
        "trustLevelNames",
        "turnstileSiteKey",
      ]);
      assert.equal(result.stripePublishableKey, "pk_live_public");
      assert.equal(result.turnstileSiteKey, "0xpublic");
      assert.equal(result.contactEmail, "hello@nightjar.test");
      assert.equal(result.supportEmail, "help@nightjar.test");
      assert.ok(!JSON.stringify(response.body).includes("secret"));
    });

    it("returns PayPal's public settings only once it's enabled and complete", async () => {
      const paypal = {
        enabled: true,
        clientId: " client-id ",
        partnerMerchantId: "PARTNER123",
        attributionId: " MIRLO_BN ",
      };
      const row = await createSiteSettings({ paypal });

      const incomplete = await requestApp
        .get("instance")
        .set("Accept", "application/json");
      assert.equal(incomplete.body.result.paypal, null);

      await prisma.settings.update({
        where: { id: row.id },
        data: {
          settings: {
            platformPercent: 7,
            paypal: { ...paypal, clientSecret: "secret" },
          },
        },
      });
      const complete = await requestApp
        .get("instance")
        .set("Accept", "application/json");
      assert.deepEqual(complete.body.result.paypal, {
        clientId: "client-id",
        attributionId: "MIRLO_BN",
        sandbox: true,
      });
      assert.ok(!JSON.stringify(complete.body).includes("secret"));
      assert.ok(!JSON.stringify(complete.body).includes("PARTNER123"));
    });

    it("falls back to the contact email when no support email is set", async () => {
      await createSiteSettings({
        instanceCustomization: { contactEmail: "hello@nightjar.test" },
      });

      const response = await requestApp
        .get("instance")
        .set("Accept", "application/json");

      assert.equal(response.body.result.supportEmail, "hello@nightjar.test");
    });

    it("reports the guide stage once the instance has a name", async () => {
      await createSiteSettings({
        instanceCustomization: { title: "Nightjar" },
      });

      const response = await requestApp
        .get("instance")
        .set("Accept", "application/json");

      assert.equal(response.body.result.setupStage, "guide");
    });

    it("reports the setup as done once it was completed", async () => {
      const row = await createSiteSettings({ instanceCustomization: {} });
      await prisma.settings.update({
        where: { id: row.id },
        data: { setupCompletedAt: new Date() },
      });

      const response = await requestApp
        .get("instance")
        .set("Accept", "application/json");

      assert.equal(response.body.result.setupStage, "done");
    });

    it("replaces a malformed colour with the default", async () => {
      await createSiteSettings({
        instanceCustomization: {
          colors: {
            button: "red; } body { display: none } .x {",
            text: " #ABCDEF ",
          },
        },
      });

      const response = await requestApp
        .get("instance")
        .set("Accept", "application/json");

      assert.equal(response.body.result.colors.button, "#be3455");
      assert.equal(response.body.result.colors.text, "#ABCDEF");
    });

    it("returns the logo with its size and the tint flag", async () => {
      const row = await createSiteSettings({
        instanceCustomization: { tintLogo: true },
      });
      const logo = await prisma.instanceLogo.create({
        data: {
          mimeType: "image/svg+xml",
          extension: "svg",
          width: 119,
          height: 40,
        },
      });
      await prisma.settings.update({
        where: { id: row.id },
        data: { logoId: logo.id },
      });

      const response = await requestApp
        .get("instance")
        .set("Accept", "application/json");

      const { result } = response.body;
      assert.equal(result.tintLogo, true);
      assert.equal(result.logo.width, 119);
      assert.equal(result.logo.height, 40);
      assert.match(result.logo.url, new RegExp(`${logo.id}\\.svg$`));
    });

    it("returns the title and text fonts with their files", async () => {
      const row = await createSiteSettings({ instanceCustomization: {} });
      const font = await prisma.font.create({
        data: {
          name: "Poster",
          category: "serif",
          files: {
            create: [
              {
                format: "woff2",
                weightMin: 100,
                weightMax: 900,
                style: "normal",
                scripts: ["latin"],
                byteSize: 1000,
              },
            ],
          },
        },
        include: { files: true },
      });
      await prisma.settings.update({
        where: { id: row.id },
        data: { headingFontId: font.id },
      });

      const response = await requestApp
        .get("instance")
        .set("Accept", "application/json");

      const { fonts } = response.body.result;
      assert.equal(fonts.body, null);
      assert.equal(fonts.heading.id, font.id);
      assert.equal(fonts.heading.family, `mi-font-${font.id}`);
      assert.equal(fonts.heading.stack, `"mi-font-${font.id}", serif`);
      assert.ok(fonts.heading.css.includes("font-weight: 100 900"));
      assert.equal(fonts.heading.files[0].weightMin, 100);
      assert.equal(fonts.heading.files[0].weightMax, 900);
      assert.match(
        fonts.heading.files[0].url,
        new RegExp(`fonts/${font.id}/${font.files[0].id}\\.woff2$`)
      );
    });

    it("hides the hero when the setting was never saved", async () => {
      await createSiteSettings({ instanceCustomization: {} });

      const response = await requestApp
        .get("instance")
        .set("Accept", "application/json");

      assert.equal(response.body.result.showHeroOnHome, false);
    });
  });
});
