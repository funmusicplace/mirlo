import assert from "node:assert";

import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";

import { clearTables, createUser } from "../../utils";
import { requestApp } from "../utils";

describe("users/{userId}/stripe/checkAccountStatus", () => {
  beforeEach(async () => {
    await clearTables();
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
