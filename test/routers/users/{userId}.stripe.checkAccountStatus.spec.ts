import assert from "node:assert";

import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";
import sinon from "sinon";
import Stripe from "stripe";

import * as stripeUtils from "../../../src/utils/stripe";
import { clearTables, createUser, stripeCanReceivePayments } from "../../utils";
import { requestApp } from "../utils";

describe("users/{userId}/stripe/checkAccountStatus", () => {
  beforeEach(async () => {
    await clearTables();
  });

  afterEach(() => {
    sinon.restore();
  });

  it("stores what Stripe reports, so the public flags follow it", async () => {
    const { user } = await createUser({
      email: "artist@test.com",
      stripeAccountId: "acct_live",
    });
    sinon.stub(stripeUtils.stripe.accounts, "retrieve").resolves({
      id: "acct_live",
      charges_enabled: true,
    } as Stripe.Response<Stripe.Account>);

    const response = await requestApp.get(
      `users/${user.id}/stripe/checkAccountStatus`
    );

    assert.equal(response.status, 200);
    assert.equal(response.body.result.chargesEnabled, true);
    assert.equal(await stripeCanReceivePayments(user.id), true);
  });

  it("turns the flag off when the account is gone from Stripe", async () => {
    const { user } = await createUser({
      email: "artist@test.com",
      stripeAccountId: "acct_gone",
      canReceivePayments: true,
    });
    sinon.stub(stripeUtils.stripe.accounts, "retrieve").rejects(
      new Stripe.errors.StripePermissionError({
        type: "invalid_request_error",
        message: "gone",
      })
    );

    const response = await requestApp.get(
      `users/${user.id}/stripe/checkAccountStatus`
    );

    assert.equal(response.status, 403);
    assert.equal(await stripeCanReceivePayments(user.id), false);
  });

  it("returns 404 for an unknown user", async () => {
    const response = await requestApp
      .get("users/999999/stripe/checkAccountStatus")
      .timeout(5000);

    assert.equal(response.status, 404);
  });

  it("reports a user without a Stripe account as unable to charge", async () => {
    const { user } = await createUser({ email: "artist@test.com" });

    const response = await requestApp.get(
      `users/${user.id}/stripe/checkAccountStatus`
    );

    assert.equal(response.status, 200);
    assert.deepEqual(response.body.result, { chargesEnabled: false });
  });
});
