import * as dotenv from "dotenv";

dotenv.config();
import assert from "assert";

import { describe, it } from "mocha";
import sinon from "sinon";
import Stripe from "stripe";
import prisma from "@mirlo/prisma";

import * as stripeUtils from "../../src/utils/stripe";
import { clearTables, createUser, stripeCanReceivePayments } from "../utils";

const stubAccount = (account: Partial<Stripe.Account>) =>
  sinon
    .stub(stripeUtils.stripe.accounts, "retrieve")
    .resolves(account as Stripe.Response<Stripe.Account>);

describe("handleAccountUpdate", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  afterEach(() => {
    sinon.restore();
  });

  it("promotes the user to verified when Stripe enables charges", async () => {
    const { user } = await createUser({
      email: "artist@test.com",
      stripeAccountId: "acct_verified",
    });
    stubAccount({ id: "acct_verified", charges_enabled: true });

    await stripeUtils.handleAccountUpdate({
      id: "acct_verified",
    } as Stripe.Account);

    const updated = await prisma.user.findUnique({ where: { id: user.id } });
    const changes = await prisma.userTrustLevelChange.findMany({
      where: { userId: user.id },
    });
    assert.equal(updated?.trustLevel, 1);
    assert.equal(await stripeCanReceivePayments(user.id), true);
    assert.equal(changes.length, 1);
    assert.equal(changes[0].reason, "PAYMENT_ACCOUNT_VERIFIED");
  });

  it("turns payments off when the account is gone from Stripe", async () => {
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

    await stripeUtils.handleAccountUpdate({
      id: "acct_gone",
    } as Stripe.Account);

    assert.equal(await stripeCanReceivePayments(user.id), false);
  });

  it("leaves the user untouched while charges are not enabled", async () => {
    const { user } = await createUser({
      email: "artist@test.com",
      stripeAccountId: "acct_pending",
    });
    stubAccount({ id: "acct_pending", charges_enabled: false });

    await stripeUtils.handleAccountUpdate({
      id: "acct_pending",
    } as Stripe.Account);

    const updated = await prisma.user.findUnique({ where: { id: user.id } });
    const changes = await prisma.userTrustLevelChange.findMany({
      where: { userId: user.id },
    });
    assert.equal(updated?.trustLevel, 0);
    assert.equal(await stripeCanReceivePayments(user.id), false);
    assert.equal(changes.length, 0);
  });
});
