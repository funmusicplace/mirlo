import assert from "node:assert";

import { describe, it } from "mocha";

import {
  formatApiRequestForLogs,
  sanitizeHeadersForLogs,
  sanitizeQueryForLogs,
} from "../../src/utils/requestLogging";

describe("requestLogging", () => {
  it("redacts query params that carry tokens, codes, keys or emails", () => {
    assert.deepEqual(
      sanitizeQueryForLogs({
        token: "abc",
        email: "fan@example.com",
        code: "123456",
        apiKey: "k",
        id: "42",
        format: "flac",
      }),
      {
        token: "[REDACTED]",
        email: "[REDACTED]",
        code: "[REDACTED]",
        apiKey: "[REDACTED]",
        id: "42",
        format: "flac",
      }
    );
  });

  it("redacts session and OIDC cookies but keeps others", () => {
    const { cookie } = sanitizeHeadersForLogs({
      cookie:
        "jwt=a; _session=b; _session.sig=c; _interaction=d; _interaction_resume.sig=e; theme=dark",
    });
    assert.equal(
      cookie,
      "jwt=[REDACTED]; _session=[REDACTED]; _session.sig=[REDACTED]; _interaction=[REDACTED]; _interaction_resume.sig=[REDACTED]; theme=dark"
    );
  });

  it("logs API requests with redacted query and only body keys", () => {
    const line = formatApiRequestForLogs({
      method: "POST",
      path: "/v1/checkout",
      query: { email: "fan@example.com", id: "42" },
      body: {
        email: "fan@example.com",
        shippingAddress: { line1: "1 Main St" },
      },
      headers: { authorization: "Bearer secret" },
    } as Parameters<typeof formatApiRequestForLogs>[0]);

    assert.equal(
      line,
      'API: POST /v1/checkout - query: {"email":"[REDACTED]","id":"42"} - bodyKeys: ["email","shippingAddress"] - headers: {"authorization":"[REDACTED]"}'
    );
  });
});
