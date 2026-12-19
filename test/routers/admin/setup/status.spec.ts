import assert from "node:assert";

import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";
import prisma from "@mirlo/prisma";

import { clearTables, createSiteSettings, createUser } from "../../../utils";
import { requestApp } from "../../utils";

describe("admin/setup/status", () => {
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
        .get("admin/setup/status")
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 401);
    });

    it("should return 401 for non-admin user", async () => {
      const { accessToken } = await createUser({ email: "user@test.com" });

      const response = await requestApp
        .get("admin/setup/status")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 401);
    });

    it("should report every check with a status and no secret", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });

      const response = await requestApp
        .get("admin/setup/status")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      const { checks, steps } = response.body.result;
      assert.deepEqual(Object.keys(checks).sort(), [
        "database",
        "publicAddress",
        "redis",
        "scheduledTasks",
        "storage",
        "worker",
      ]);
      for (const check of Object.values<{ status: string }>(checks)) {
        assert.ok(["ok", "warning", "error"].includes(check.status));
      }
      assert.equal(checks.database.status, "ok");
      assert.ok(checks.database.migrations > 0);
      assert.equal(checks.redis.status, "ok");
      assert.equal(steps.identity, false);
      assert.equal(steps.platformPolicy, false);
      assert.equal(steps.spamProtection, false);
      const body = JSON.stringify(response.body);
      assert.ok(!body.includes(process.env.JWT_SECRET ?? "unset"));
      assert.ok(!body.includes("postgresql://"));
    });

    it("should report the steps already done from the settings", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      const row = await createSiteSettings({
        instanceCustomization: { title: "Nightjar" },
        emailProvider: {
          provider: "smtp",
          fromEmail: "hello@nightjar.test",
          smtp: { host: "mail.test" },
        },
        stripe: {
          key: "sk_test_saved",
          webhookConnectSigningSecret: "whsec_1",
        },
        cloudflareTurnstileSecret: "turnstile-secret",
        cloudflareTurnstileSiteKey: "turnstile-site-key",
      });
      await prisma.settings.update({
        where: { id: row.id },
        data: { contentPolicy: "No spam." },
      });

      const response = await requestApp
        .get("admin/setup/status")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.deepEqual(response.body.result.steps, {
        identity: true,
        email: true,
        platformPolicy: true,
        payments: true,
        spamProtection: true,
      });
    });

    it("should count payments as done when only PayPal is enabled", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({
        paypal: {
          enabled: true,
          clientId: "client-id",
          clientSecret: "secret",
          partnerMerchantId: "PARTNER123",
          attributionId: "MIRLO_BN",
        },
      });

      const response = await requestApp
        .get("admin/setup/status")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.body.result.steps.payments, true);
    });

    it("should not count spam protection as done without a site key", async () => {
      const { accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
      });
      await createSiteSettings({
        cloudflareTurnstileSecret: "turnstile-secret",
      });

      const response = await requestApp
        .get("admin/setup/status")
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.body.result.steps.spamProtection, false);
    });
  });
});
