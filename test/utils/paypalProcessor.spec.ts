import assert from "node:assert";

import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";
import sinon from "sinon";

import {
  PAYPAL_FEATURES,
  PayPalPaymentProcessor,
} from "../../src/utils/payments/paypalProcessor";
import { redactPayPalBody } from "../../src/utils/paypal/request";
import { clearTables, createSiteSettings } from "../utils";

const paypal = {
  enabled: true,
  sandbox: true,
  clientId: "client-id",
  clientSecret: "secret",
  partnerMerchantId: "PARTNER123",
  attributionId: "MIRLO_BN",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "paypal-debug-id": "debug-1" },
  });

const tokenResponse = () =>
  json({ access_token: "token-1", expires_in: 32400 });

const merchant = (overrides: Record<string, unknown> = {}) => ({
  merchant_id: "MERCHANT1",
  payments_receivable: true,
  primary_email_confirmed: true,
  primary_email: "seller@example.com",
  primary_currency: "EUR",
  oauth_integrations: [
    {
      oauth_third_party: [
        { partner_client_id: "client-id", scopes: ["payments"] },
      ],
    },
  ],
  ...overrides,
});

describe("PayPalPaymentProcessor", () => {
  const processor = new PayPalPaymentProcessor();
  let fetchStub: sinon.SinonStub;

  beforeEach(async () => {
    await clearTables();
    await createSiteSettings({ platformPercent: 10, paypal });
    await processor.refresh();
    fetchStub = sinon.stub(globalThis, "fetch");
  });

  afterEach(() => {
    sinon.restore();
  });

  const call = (index: number) => {
    const [url, init] = fetchStub.getCall(index).args as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    return {
      url,
      init,
      headers,
      body:
        init.body && headers["Content-Type"] === "application/json"
          ? JSON.parse(String(init.body))
          : init.body,
    };
  };

  it("asks Partner Referrals for a sign-up link with the BN code", async () => {
    fetchStub.onCall(0).resolves(tokenResponse());
    fetchStub.onCall(1).resolves(
      json({
        links: [
          { rel: "self", href: "https://api/self" },
          { rel: "action_url", href: "https://paypal/signup" },
        ],
      })
    );

    const url = await processor.startOnboarding({
      user: { id: 7, email: "seller@example.com", name: "Seller" },
      returnUrl: "https://api/return",
      refreshUrl: "https://api/refresh",
    });

    assert.equal(url, "https://paypal/signup");
    const token = call(0);
    assert.equal(token.url, "https://api-m.sandbox.paypal.com/v1/oauth2/token");
    assert.equal(
      token.headers.Authorization,
      `Basic ${Buffer.from("client-id:secret").toString("base64")}`
    );
    const referral = call(1);
    assert.equal(
      referral.url,
      "https://api-m.sandbox.paypal.com/v2/customer/partner-referrals"
    );
    assert.equal(referral.headers.Authorization, "Bearer token-1");
    assert.equal(referral.headers["PayPal-Partner-Attribution-Id"], "MIRLO_BN");
    assert.equal(referral.body.tracking_id, "7");
    assert.equal(referral.body.email, "seller@example.com");
    assert.equal(
      referral.body.partner_config_override.return_url,
      "https://api/return"
    );
    assert.deepEqual(
      referral.body.operations[0].api_integration_preference
        .rest_api_integration.third_party_details.features,
      PAYPAL_FEATURES
    );
    assert.deepEqual(referral.body.products, ["EXPRESS_CHECKOUT"]);
  });

  it("reuses the access token until it expires", async () => {
    fetchStub.onCall(0).resolves(tokenResponse());
    fetchStub.onCall(1).resolves(json(merchant()));
    fetchStub.onCall(2).resolves(json(merchant()));

    await processor.getAccountStatus("MERCHANT1");
    await processor.getAccountStatus("MERCHANT1");

    assert.equal(fetchStub.callCount, 3);
    assert.match(
      call(1).url,
      /\/v1\/customer\/partners\/PARTNER123\/merchant-integrations\/MERCHANT1$/
    );
  });

  it("can receive payments only when all three checks pass", async () => {
    fetchStub.onCall(0).resolves(tokenResponse());
    fetchStub.onCall(1).resolves(json(merchant()));
    fetchStub.onCall(2).resolves(
      json(
        merchant({
          primary_email_confirmed: false,
          payments_receivable: false,
          oauth_integrations: [],
        })
      )
    );

    const ready = await processor.getAccountStatus("MERCHANT1");
    assert.deepEqual(ready, {
      accountId: "MERCHANT1",
      canReceivePayments: true,
      email: "seller@example.com",
      currency: "eur",
      scopes: ["payments"],
      problems: [],
    });

    const notReady = await processor.getAccountStatus("MERCHANT1");
    assert.equal(notReady?.canReceivePayments, false);
    assert.deepEqual(notReady?.problems, [
      "emailNotConfirmed",
      "paymentsNotReceivable",
      "permissionsMissing",
    ]);
  });

  it("ignores scopes granted to another partner", async () => {
    fetchStub.onCall(0).resolves(tokenResponse());
    fetchStub.onCall(1).resolves(
      json(
        merchant({
          oauth_integrations: [
            {
              oauth_third_party: [
                { partner_client_id: "someone-else", scopes: ["payments"] },
              ],
            },
          ],
        })
      )
    );

    const status = await processor.getAccountStatus("MERCHANT1");
    assert.deepEqual(status?.problems, ["permissionsMissing"]);
  });

  it("returns null for a merchant PayPal doesn't know", async () => {
    fetchStub.onCall(0).resolves(tokenResponse());
    fetchStub.onCall(1).resolves(json({ name: "RESOURCE_NOT_FOUND" }, 404));

    assert.equal(await processor.getAccountStatus("GONE"), null);
  });

  it("looks the merchant up by the user's tracking id", async () => {
    fetchStub.onCall(0).resolves(tokenResponse());
    fetchStub
      .onCall(1)
      .resolves(json({ merchant_id: "MERCHANT1", tracking_id: "7" }));

    assert.equal(await processor.completeOnboarding(7), "MERCHANT1");
    assert.equal(
      call(1).url,
      "https://api-m.sandbox.paypal.com/v1/customer/partners/PARTNER123/merchant-integrations?tracking_id=7"
    );
  });

  it("returns null when no merchant finished onboarding for the user", async () => {
    fetchStub.onCall(0).resolves(tokenResponse());
    fetchStub.onCall(1).resolves(json({ name: "RESOURCE_NOT_FOUND" }, 404));

    assert.equal(await processor.completeOnboarding(7), null);
  });

  it("redacts personal details and links from logged bodies", () => {
    assert.deepEqual(
      redactPayPalBody({
        merchant_id: "M1",
        primary_email: "a@b.c",
        payer: { name: { given_name: "A" }, email_address: "a@b.c" },
        items: [{ name: "Album", quantity: "1" }],
        links: [{ rel: "action_url", href: "https://paypal/signup?token" }],
      }),
      {
        merchant_id: "M1",
        primary_email: "[redacted]",
        payer: { name: "[redacted]", email_address: "[redacted]" },
        items: [{ name: "[redacted]", quantity: "1" }],
        links: [{ rel: "action_url", href: "[redacted]" }],
      }
    );
  });
});
