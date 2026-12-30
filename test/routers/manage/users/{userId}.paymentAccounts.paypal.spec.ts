import assert from "node:assert";

import prisma from "@mirlo/prisma";
import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";

import { clearTables, createSiteSettings, createUser } from "../../../utils";
import { requestApp } from "../../utils";

const enabledPayPal = {
  enabled: true,
  sandbox: true,
  clientId: "client-id",
  clientSecret: "secret",
  partnerMerchantId: "PARTNER123",
  attributionId: "MIRLO_BN",
};

describe("manage/users/{userId}/paymentAccounts/paypal", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  it("hides PayPal from users without the paypal feature flag", async () => {
    await createSiteSettings({ platformPercent: 10, paypal: enabledPayPal });
    const { user, accessToken } = await createUser({
      email: "unflagged@example.com",
    });

    for (const path of ["paypal", "paypal/connect"]) {
      const response = await requestApp
        .get(`manage/users/${user.id}/paymentAccounts/${path}`)
        .set("Cookie", [`jwt=${accessToken}`])
        .redirects(0);
      assert.equal(response.status, 404, path);
    }
  });

  it("hides PayPal when the instance has it turned off, even for flagged users", async () => {
    await createSiteSettings({
      platformPercent: 10,
      paypal: { ...enabledPayPal, enabled: false },
    });
    const { user, accessToken } = await createUser({
      email: "flagged@example.com",
      featureFlags: ["paypal"],
    });

    const response = await requestApp
      .get(`manage/users/${user.id}/paymentAccounts/paypal/connect`)
      .set("Cookie", [`jwt=${accessToken}`])
      .redirects(0);
    assert.equal(response.status, 404);
  });

  it("returns null status for a flagged user who hasn't connected PayPal", async () => {
    await createSiteSettings({ platformPercent: 10, paypal: enabledPayPal });
    const { user, accessToken } = await createUser({
      email: "flagged@example.com",
      featureFlags: ["paypal"],
    });

    const response = await requestApp
      .get(`manage/users/${user.id}/paymentAccounts/paypal`)
      .set("Cookie", [`jwt=${accessToken}`]);
    assert.equal(response.status, 200);
    assert.equal(response.body.result, null);
  });

  it("won't show another user's payment account", async () => {
    await createSiteSettings({ platformPercent: 10, paypal: enabledPayPal });
    const { user: other } = await createUser({ email: "other@example.com" });
    const { accessToken } = await createUser({
      email: "flagged@example.com",
      featureFlags: ["paypal"],
    });

    const response = await requestApp
      .get(`manage/users/${other.id}/paymentAccounts/paypal`)
      .set("Cookie", [`jwt=${accessToken}`]);
    assert.equal(response.status, 401);
  });

  it("doesn't store a merchant id returned to someone who isn't logged in as that user", async () => {
    await createSiteSettings({ platformPercent: 10, paypal: enabledPayPal });
    const { user } = await createUser({
      email: "flagged@example.com",
      featureFlags: ["paypal"],
    });

    const response = await requestApp
      .get(
        `manage/users/${user.id}/paymentAccounts/paypal/connectComplete?merchantIdInPayPal=ATTACKER`
      )
      .redirects(0);
    assert.equal(response.status, 302);
    assert.match(response.headers.location, /paypalConnect=failed/);
    assert.equal(await prisma.paymentAccount.count(), 0);
  });
});
