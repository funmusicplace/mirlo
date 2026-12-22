import * as dotenv from "dotenv";

dotenv.config();
import assert from "assert";

import { describe, it } from "mocha";
import prisma from "@mirlo/prisma";

import { recordPaymentAccountStatus } from "../../src/utils/paymentAccountStatus";
import { clearTables, createUser, stripeCanReceivePayments } from "../utils";

describe("recordPaymentAccountStatus", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  it("stores the flag and promotes the user when payments become possible", async () => {
    const { user } = await createUser({
      email: "artist@test.com",
      stripeAccountId: "acct_1",
    });

    const result = await recordPaymentAccountStatus("STRIPE", "acct_1", true);

    const updated = await prisma.user.findUnique({ where: { id: user.id } });
    const changes = await prisma.userTrustLevelChange.findMany({
      where: { userId: user.id },
    });
    assert.deepEqual(result, { found: true, updated: true });
    assert.equal(await stripeCanReceivePayments(user.id), true);
    assert.equal(updated?.trustLevel, 1);
    assert.equal(changes.length, 1);
    assert.equal(changes[0].reason, "PAYMENT_ACCOUNT_VERIFIED");
  });

  it("does nothing when the flag is already up to date", async () => {
    const { user } = await createUser({
      email: "artist@test.com",
      stripeAccountId: "acct_1",
      canReceivePayments: true,
    });

    const result = await recordPaymentAccountStatus("STRIPE", "acct_1", true);

    const changes = await prisma.userTrustLevelChange.findMany({
      where: { userId: user.id },
    });
    assert.deepEqual(result, { found: true, updated: false });
    assert.equal(changes.length, 0);
  });

  it("clears the flag without touching the trust level when payments get disabled", async () => {
    const { user } = await createUser({
      email: "artist@test.com",
      stripeAccountId: "acct_1",
      canReceivePayments: true,
      trustLevel: 1,
    });

    const result = await recordPaymentAccountStatus("STRIPE", "acct_1", false);

    const updated = await prisma.user.findUnique({ where: { id: user.id } });
    const changes = await prisma.userTrustLevelChange.findMany({
      where: { userId: user.id },
    });
    assert.deepEqual(result, { found: true, updated: true });
    assert.equal(await stripeCanReceivePayments(user.id), false);
    assert.equal(updated?.trustLevel, 1);
    assert.equal(changes.length, 0);
  });

  it("reports an account no user has connected", async () => {
    const result = await recordPaymentAccountStatus(
      "STRIPE",
      "acct_unknown",
      true
    );

    assert.deepEqual(result, { found: false, updated: false });
  });
});
