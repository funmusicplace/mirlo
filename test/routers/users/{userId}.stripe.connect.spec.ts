import assert from "node:assert";

import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";

import { requestApp } from "../utils";

describe("users/{userId}/stripe/connect redirects", () => {
  it("redirects the old connect path to manage, keeping the query", async () => {
    const response = await requestApp.get("users/12/stripe/connect?a=1");

    assert.equal(response.status, 302);
    assert.equal(
      response.headers.location,
      "/v1/manage/users/12/paymentAccounts/stripe/connect?a=1"
    );
  });

  it("redirects the old reset paths to manage, keeping the method", async () => {
    for (const name of ["reset", "resetCode"]) {
      const response = await requestApp.post(`users/12/stripe/${name}`);

      assert.equal(response.status, 308);
      assert.equal(
        response.headers.location,
        `/v1/manage/users/12/paymentAccounts/stripe/${name}`
      );
    }
  });

  it("redirects the old connectComplete path to manage", async () => {
    const response = await requestApp.get("users/12/stripe/connectComplete");

    assert.equal(response.status, 302);
    assert.equal(
      response.headers.location,
      "/v1/manage/users/12/paymentAccounts/stripe/connectComplete"
    );
  });
});
