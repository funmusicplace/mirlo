import * as dotenv from "dotenv";

dotenv.config();
import assert from "assert";

import { describe, it } from "mocha";
import sinon from "sinon";
import prisma from "@mirlo/prisma";

import syncPaymentAccountStatuses from "../../src/jobs/tasks/sync-payment-account-statuses";
import { PaymentAccountStatus } from "../../src/utils/payments/PaymentProcessor";
import { StripePaymentProcessor } from "../../src/utils/payments/stripeProcessor";
import { clearTables, createUser, stripeCanReceivePayments } from "../utils";

const stubAccountList = (
  accounts: { id: string; charges_enabled: boolean }[]
) =>
  sinon
    .stub(StripePaymentProcessor.prototype, "listAccountStatuses")
    .callsFake(async function* (): AsyncIterable<PaymentAccountStatus> {
      for (const account of accounts) {
        yield {
          accountId: account.id,
          canReceivePayments: account.charges_enabled,
        };
      }
    });

describe("syncPaymentAccountStatuses", () => {
  let refresh: sinon.SinonStub;

  beforeEach(async () => {
    refresh = sinon
      .stub(StripePaymentProcessor.prototype, "refresh")
      .resolves();
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  afterEach(() => {
    sinon.restore();
  });

  it("refreshes the flag for every matched account and promotes the verified ones", async () => {
    const { user: verified } = await createUser({
      email: "verified@test.com",
      stripeAccountId: "acct_verified",
    });
    const { user: pending } = await createUser({
      email: "pending@test.com",
      stripeAccountId: "acct_pending",
    });
    const { user: disabled } = await createUser({
      email: "disabled@test.com",
      stripeAccountId: "acct_disabled",
      canReceivePayments: true,
      trustLevel: 1,
    });
    const { user: unknownToStripe } = await createUser({
      email: "unknown@test.com",
      stripeAccountId: "acct_unknown",
    });
    stubAccountList([
      { id: "acct_verified", charges_enabled: true },
      { id: "acct_pending", charges_enabled: false },
      { id: "acct_disabled", charges_enabled: false },
      { id: "acct_not_a_mirlo_user", charges_enabled: true },
    ]);

    const summary = await syncPaymentAccountStatuses();

    assert.deepEqual(summary, { accounts: 4, matched: 3, updated: 2 });

    const users = await prisma.user.findMany({
      select: {
        id: true,
        trustLevel: true,
        paymentAccounts: { select: { canReceivePayments: true } },
      },
    });
    const byId = new Map(
      users.map(({ paymentAccounts, ...u }) => [
        u.id,
        { ...u, canReceivePayments: paymentAccounts[0]?.canReceivePayments },
      ])
    );
    assert.deepEqual(byId.get(verified.id), {
      id: verified.id,
      trustLevel: 1,
      canReceivePayments: true,
    });
    assert.deepEqual(byId.get(pending.id), {
      id: pending.id,
      trustLevel: 0,
      canReceivePayments: false,
    });
    assert.deepEqual(byId.get(disabled.id), {
      id: disabled.id,
      trustLevel: 1,
      canReceivePayments: false,
    });
    assert.deepEqual(byId.get(unknownToStripe.id), {
      id: unknownToStripe.id,
      trustLevel: 0,
      canReceivePayments: false,
    });
  });

  it("turns payments off for an enabled account the processor no longer lists", async () => {
    const { user: disconnected } = await createUser({
      email: "disconnected@test.com",
      stripeAccountId: "acct_disconnected",
      canReceivePayments: true,
    });
    const { user: listed } = await createUser({
      email: "listed@test.com",
      stripeAccountId: "acct_listed",
      canReceivePayments: true,
    });
    stubAccountList([{ id: "acct_listed", charges_enabled: true }]);

    const summary = await syncPaymentAccountStatuses();

    assert.deepEqual(summary, { accounts: 2, matched: 1, updated: 1 });
    assert.equal(await stripeCanReceivePayments(disconnected.id), false);
    assert.equal(await stripeCanReceivePayments(listed.id), true);
  });

  it("keeps the flags when listing fails partway", async () => {
    const { user } = await createUser({
      email: "enabled@test.com",
      stripeAccountId: "acct_enabled",
      canReceivePayments: true,
    });
    sinon
      .stub(StripePaymentProcessor.prototype, "listAccountStatuses")
      .callsFake(async function* (): AsyncIterable<PaymentAccountStatus> {
        yield { accountId: "acct_other", canReceivePayments: true };
        throw new Error("rate limited");
      });

    const summary = await syncPaymentAccountStatuses();

    assert.ok(summary.error?.includes("rate limited"));
    assert.equal(await stripeCanReceivePayments(user.id), true);
  });

  it("reports the failure in the summary when the processor call fails", async () => {
    const { user } = await createUser({
      email: "verified@test.com",
      stripeAccountId: "acct_verified",
    });
    sinon
      .stub(StripePaymentProcessor.prototype, "listAccountStatuses")
      .throws(new Error("No API key provided"));

    const summary = await syncPaymentAccountStatuses();

    const updated = await prisma.user.findUnique({ where: { id: user.id } });
    assert.equal(summary.accounts, 1);
    assert.equal(summary.matched, 0);
    assert.ok(summary.error?.includes("No API key provided"));
    assert.equal(updated?.trustLevel, 0);
  });

  it("refreshes the processor before listing accounts", async () => {
    stubAccountList([]);

    await syncPaymentAccountStatuses();

    assert.equal(refresh.calledOnce, true);
  });

  it("writes nothing when everything is already in sync", async () => {
    const { user } = await createUser({
      email: "verified@test.com",
      stripeAccountId: "acct_verified",
      canReceivePayments: true,
      trustLevel: 1,
    });
    stubAccountList([{ id: "acct_verified", charges_enabled: true }]);

    const summary = await syncPaymentAccountStatuses();

    const changes = await prisma.userTrustLevelChange.findMany({
      where: { userId: user.id },
    });
    assert.deepEqual(summary, { accounts: 1, matched: 1, updated: 0 });
    assert.equal(changes.length, 0);
  });
});
