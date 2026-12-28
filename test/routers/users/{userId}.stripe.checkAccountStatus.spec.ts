import assert from "node:assert";

import * as dotenv from "dotenv";
import { NextFunction, Request, Response } from "express";
dotenv.config();
import { describe, it } from "mocha";
import sinon from "sinon";
import Stripe from "stripe";

import checkAccountStatus from "../../../src/routers/v1/users/{userId}/stripe/checkAccountStatus";
import { AppError } from "../../../src/utils/error";
import * as stripeUtils from "../../../src/utils/stripe";
import { clearTables, createUser, stripeCanReceivePayments } from "../../utils";
import { requestApp } from "../utils";

const callCheckAccountStatus = async (userId: number) => {
  const json = sinon.stub();
  const res = { status: sinon.stub().returnsThis(), json };
  const next = sinon.stub();
  await checkAccountStatus().GET[1](
    { params: { userId: String(userId) } } as unknown as Request,
    res as unknown as Response,
    next as unknown as NextFunction
  );
  return { json, next };
};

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

    const { json, next } = await callCheckAccountStatus(user.id);

    assert.equal(next.called, false);
    assert.equal(json.firstCall.args[0].result.chargesEnabled, true);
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

    const { next } = await callCheckAccountStatus(user.id);

    const error = next.firstCall.args[0];
    assert.ok(error instanceof AppError);
    assert.equal(error.httpCode, 403);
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
