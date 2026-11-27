import assert from "node:assert";

import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";
import request from "supertest";

describe("cspReports", () => {
  it("accepts a browser CSP report", async () => {
    const response = await request(`${process.env.API_DOMAIN}/v1/`)
      .post("cspReports")
      .set("Content-Type", "application/csp-report")
      .send(
        JSON.stringify({
          "csp-report": {
            "document-uri": "https://mirlo.example/artist?token=secret",
            "violated-directive": "script-src",
            "blocked-uri": "inline",
          },
        })
      );

    assert.equal(response.status, 204);
  });

  it("sends a report-only policy with HTML pages", async () => {
    const response = await request(`${process.env.API_DOMAIN}`).get("/");

    const policy = response.headers["content-security-policy-report-only"];
    assert.ok(policy?.includes("script-src 'self'"));
    assert.ok(policy?.includes("report-uri /v1/cspReports"));
    assert.equal(
      response.headers["content-security-policy"],
      "frame-ancestors 'none'"
    );
  });
});
