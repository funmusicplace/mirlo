import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";

import { clearTables, createUser } from "../utils";
import assert from "node:assert";
import cleanUpUserAccounts from "../../src/jobs/clean-up-user-accounts";
import prisma from "@mirlo/prisma";

describe("clean-up-user-accounts", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  it("should run with no user accounts found", async () => {
    await cleanUpUserAccounts();
  });

  it("should scramble a user account more than 6 months old", async () => {
    const today = new Date();
    const sevenMonthsAgo = today.setMonth(today.getMonth() - 7);

    const { user } = await createUser({
      email: "test@test.com",
      deletedAt: new Date(sevenMonthsAgo),
      accountingEmail: "accounts@example.com",
      pendingEmail: "new@example.com",
      pendingEmailToken: "0b7c9d1e-6a3f-4b8e-9c2d-1f0e5a4b3c2d",
      pendingEmailExpiration: new Date(),
      emailBounceReason: "bounced at test@test.com",
    });

    await cleanUpUserAccounts();

    const refreshedUser = await prisma.user.findFirst({
      where: { id: user.id, deletedAt: { not: null } },
    });

    assert.equal(refreshedUser?.name, "deletedUser");
    assert.match(refreshedUser?.email ?? "", /@deleted$/);
    assert.equal(refreshedUser?.accountingEmail, null);
    assert.equal(refreshedUser?.pendingEmail, null);
    const { pendingEmailToken } = await prisma.user.findFirstOrThrow({
      where: { id: user.id, deletedAt: { not: null } },
      select: { pendingEmailToken: true },
    });
    assert.equal(pendingEmailToken, null);
    assert.equal(refreshedUser?.pendingEmailExpiration, null);
    assert.equal(refreshedUser?.emailBounceReason, null);
  });
});
