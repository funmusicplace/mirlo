import assert from "node:assert";

import prisma from "@mirlo/prisma";
import { PaymentProcessorName } from "@mirlo/prisma/client";
import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";

import {
  findAccountId,
  paymentAccountResetCode,
  setPaymentAccount,
} from "../../../../src/utils/payments/paymentAccount";
import { clearTables, createUser } from "../../../utils";
import { requestApp } from "../../utils";

const seedCode = async (
  userId: number,
  code: string,
  offsetMs = 0,
  processor: PaymentProcessorName = PaymentProcessorName.STRIPE
) => {
  await prisma.user.update({
    where: { id: userId },
    data: {
      userConfirmationCode: paymentAccountResetCode(processor, code),
      userConfirmationCodeExpiration: new Date(Date.now() + offsetMs),
    },
  });
};

describe("manage/users/{userId}/paymentAccounts/{processor}/resetCode", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  it("stores a 6-digit code for the processor on the user (#2085 PR feedback)", async () => {
    const { user, accessToken } = await createUser({
      email: "send-code@artist.com",
      emailConfirmationToken: null,
    });

    const response = await requestApp
      .post(`manage/users/${user.id}/paymentAccounts/stripe/resetCode`)
      .send({})
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 200);
    const refreshed = await prisma.user.findUnique({
      where: { id: user.id },
      omit: { userConfirmationCode: false },
    });
    assert.ok(
      refreshed?.userConfirmationCode &&
        /^STRIPE:\d{6}$/.test(refreshed.userConfirmationCode),
      `expected a 6-digit code on the user, got: ${refreshed?.userConfirmationCode}`
    );
    assert.ok(
      refreshed?.userConfirmationCodeExpiration &&
        refreshed.userConfirmationCodeExpiration > new Date(),
      "expected a future expiration on the user"
    );
  });

  it("rejects sending a code for another user's account", async () => {
    const { accessToken } = await createUser({
      email: "intruder-code@artist.com",
      emailConfirmationToken: null,
    });
    const { user: victim } = await createUser({
      email: "victim-code@artist.com",
      emailConfirmationToken: null,
    });

    const response = await requestApp
      .post(`manage/users/${victim.id}/paymentAccounts/stripe/resetCode`)
      .send({})
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 401);
    const refreshed = await prisma.user.findUnique({
      where: { id: victim.id },
      omit: { userConfirmationCode: false },
    });
    assert.equal(refreshed?.userConfirmationCode, null);
  });
});

describe("manage/users/{userId}/paymentAccounts/{processor}/reset", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  it("clears stripeAccountId with correct password + verification code (#2085 PR feedback)", async () => {
    const password = "test1234";
    const { user, accessToken } = await createUser({
      email: "reset@artist.com",
      password,
      emailConfirmationToken: null,
    });
    await setPaymentAccount(
      user.id,
      PaymentProcessorName.STRIPE,
      "acct_orphaned"
    );
    await seedCode(user.id, "424242", 15 * 60 * 1000);

    const response = await requestApp
      .post(`manage/users/${user.id}/paymentAccounts/stripe/reset`)
      .send({ password, code: "424242" })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.result.accountId, null);

    const refreshed = await prisma.user.findFirst({
      where: { id: user.id },
      omit: { userConfirmationCode: false },
    });
    assert.equal(
      await findAccountId(user.id, PaymentProcessorName.STRIPE),
      null
    );
    // Code consumed on success so it can't be reused
    assert.equal(refreshed?.userConfirmationCode, null);
    assert.equal(refreshed?.userConfirmationCodeExpiration, null);
  });

  it("clears only the named processor's account", async () => {
    const password = "test1234";
    const { user, accessToken } = await createUser({
      email: "two-processors@artist.com",
      password,
      emailConfirmationToken: null,
    });
    await setPaymentAccount(user.id, PaymentProcessorName.STRIPE, "acct_keep");
    await setPaymentAccount(user.id, PaymentProcessorName.PAYPAL, "MERCHANT1");
    await seedCode(
      user.id,
      "424242",
      15 * 60 * 1000,
      PaymentProcessorName.PAYPAL
    );

    const response = await requestApp
      .post(`manage/users/${user.id}/paymentAccounts/paypal/reset`)
      .send({ password, code: "424242" })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.result.processor, PaymentProcessorName.PAYPAL);
    assert.equal(
      await findAccountId(user.id, PaymentProcessorName.PAYPAL),
      null
    );
    assert.equal(
      await findAccountId(user.id, PaymentProcessorName.STRIPE),
      "acct_keep"
    );
  });

  it("rejects a code that was sent for another processor", async () => {
    const password = "test1234";
    const { user, accessToken } = await createUser({
      email: "wrong-processor@artist.com",
      password,
      emailConfirmationToken: null,
    });
    await setPaymentAccount(user.id, PaymentProcessorName.PAYPAL, "MERCHANT1");
    await seedCode(user.id, "424242", 15 * 60 * 1000);

    const response = await requestApp
      .post(`manage/users/${user.id}/paymentAccounts/paypal/reset`)
      .send({ password, code: "424242" })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 401);
    assert.equal(
      await findAccountId(user.id, PaymentProcessorName.PAYPAL),
      "MERCHANT1"
    );
  });

  it("rejects an unknown processor without consuming the code", async () => {
    const password = "test1234";
    const { user, accessToken } = await createUser({
      email: "unknown-processor@artist.com",
      password,
      emailConfirmationToken: null,
    });
    await seedCode(user.id, "424242", 15 * 60 * 1000);

    const response = await requestApp
      .post(`manage/users/${user.id}/paymentAccounts/venmo/reset`)
      .send({ password, code: "424242" })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 404);
    const refreshed = await prisma.user.findFirst({
      where: { id: user.id },
      omit: { userConfirmationCode: false },
    });
    assert.equal(refreshed?.userConfirmationCode, "STRIPE:424242");
  });

  it("accepts a code with spaces (matches the EmailVerification UI's display format)", async () => {
    const password = "test1234";
    const { user, accessToken } = await createUser({
      email: "spaced-code@artist.com",
      password,
      emailConfirmationToken: null,
    });
    await setPaymentAccount(
      user.id,
      PaymentProcessorName.STRIPE,
      "acct_orphaned"
    );
    await seedCode(user.id, "424242", 15 * 60 * 1000);

    const response = await requestApp
      .post(`manage/users/${user.id}/paymentAccounts/stripe/reset`)
      .send({ password, code: "42 42 42" })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 200);
  });

  it("rejects a wrong code", async () => {
    const password = "test1234";
    const { user, accessToken } = await createUser({
      email: "wrong-code@artist.com",
      password,
      emailConfirmationToken: null,
    });
    await setPaymentAccount(
      user.id,
      PaymentProcessorName.STRIPE,
      "acct_orphaned"
    );
    await seedCode(user.id, "111111", 15 * 60 * 1000);

    const response = await requestApp
      .post(`manage/users/${user.id}/paymentAccounts/stripe/reset`)
      .send({ password, code: "999999" })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 401);
    const refreshed = await prisma.user.findFirst({
      where: { id: user.id },
      omit: { userConfirmationCode: false },
    });
    assert.equal(
      await findAccountId(user.id, PaymentProcessorName.STRIPE),
      "acct_orphaned"
    );
    // Stored code preserved so the user can retry with the right one
    assert.equal(refreshed?.userConfirmationCode, "STRIPE:111111");
  });

  it("rejects an expired code", async () => {
    const password = "test1234";
    const { user, accessToken } = await createUser({
      email: "expired-code@artist.com",
      password,
      emailConfirmationToken: null,
    });
    await setPaymentAccount(
      user.id,
      PaymentProcessorName.STRIPE,
      "acct_orphaned"
    );
    await seedCode(user.id, "424242", -60 * 1000); // expired one minute ago

    const response = await requestApp
      .post(`manage/users/${user.id}/paymentAccounts/stripe/reset`)
      .send({ password, code: "424242" })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 401);
    assert.equal(
      await findAccountId(user.id, PaymentProcessorName.STRIPE),
      "acct_orphaned"
    );
  });

  it("rejects when no code has been requested", async () => {
    const password = "test1234";
    const { user, accessToken } = await createUser({
      email: "no-code@artist.com",
      password,
      emailConfirmationToken: null,
    });
    await setPaymentAccount(
      user.id,
      PaymentProcessorName.STRIPE,
      "acct_orphaned"
    );

    const response = await requestApp
      .post(`manage/users/${user.id}/paymentAccounts/stripe/reset`)
      .send({ password, code: "424242" })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 401);
  });

  it("rejects when the code is missing from the body", async () => {
    const password = "test1234";
    const { user, accessToken } = await createUser({
      email: "missing-code@artist.com",
      password,
      emailConfirmationToken: null,
    });
    await seedCode(user.id, "424242", 15 * 60 * 1000);

    const response = await requestApp
      .post(`manage/users/${user.id}/paymentAccounts/stripe/reset`)
      .send({ password })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 400);
  });

  it("rejects a wrong password", async () => {
    const { user, accessToken } = await createUser({
      email: "wrongpw@artist.com",
      password: "correct-pw",
      emailConfirmationToken: null,
    });
    await setPaymentAccount(
      user.id,
      PaymentProcessorName.STRIPE,
      "acct_orphaned"
    );
    await seedCode(user.id, "424242", 15 * 60 * 1000);

    const response = await requestApp
      .post(`manage/users/${user.id}/paymentAccounts/stripe/reset`)
      .send({ password: "wrong-pw", code: "424242" })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 401);
    assert.equal(
      await findAccountId(user.id, PaymentProcessorName.STRIPE),
      "acct_orphaned"
    );
  });

  it("rejects resetting another user's stripe account", async () => {
    const password = "test1234";
    const { accessToken } = await createUser({
      email: "intruder@artist.com",
      password,
      emailConfirmationToken: null,
    });
    const { user: victim } = await createUser({
      email: "victim@artist.com",
      password: "victim-pw",
      emailConfirmationToken: null,
    });
    await setPaymentAccount(
      victim.id,
      PaymentProcessorName.STRIPE,
      "acct_victim"
    );
    await seedCode(victim.id, "424242", 15 * 60 * 1000);

    const response = await requestApp
      .post(`manage/users/${victim.id}/paymentAccounts/stripe/reset`)
      .send({ password, code: "424242" })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 401);

    assert.equal(
      await findAccountId(victim.id, PaymentProcessorName.STRIPE),
      "acct_victim"
    );
  });

  it("is a no-op when no stripeAccountId is set (but still consumes the code)", async () => {
    const password = "test1234";
    const { user, accessToken } = await createUser({
      email: "no-stripe@artist.com",
      password,
      emailConfirmationToken: null,
    });
    await seedCode(user.id, "424242", 15 * 60 * 1000);

    const response = await requestApp
      .post(`manage/users/${user.id}/paymentAccounts/stripe/reset`)
      .send({ password, code: "424242" })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.result.accountId, null);

    const refreshed = await prisma.user.findFirst({
      where: { id: user.id },
      omit: { userConfirmationCode: false },
    });
    assert.equal(refreshed?.userConfirmationCode, null);
  });
});
