import assert from "node:assert";
import crypto from "node:crypto";

import * as cheerio from "cheerio";
import express from "express";
import { describe, it } from "mocha";
import request from "supertest";

import {
  contentSecurityPolicyDirectives,
  inlineScriptHashes,
  reportOnlyContentSecurityPolicy,
} from "../../src/utils/contentSecurityPolicy";

const sha256 = (text: string) =>
  `'sha256-${crypto.createHash("sha256").update(text).digest("base64")}'`;

const html = `<!doctype html><html><head>
<script>window.a = "</div> & <b>";</script>
<script type="module">import.meta.url;</script>
<script nomodule>!function(){}()</script>
<script src="/assets/index.js"></script>
<script type="application/json" id="__MIRLO_INSTANCE__">{"a":1}</script>
<script type="application/ld+json">{"@context":"https://schema.org"}</script>
</head><body></body></html>`;

describe("contentSecurityPolicy", () => {
  it("hashes executable inline scripts only", () => {
    assert.deepEqual(inlineScriptHashes(html), [
      sha256('window.a = "</div> & <b>";'),
      sha256("import.meta.url;"),
      sha256("!function(){}()"),
    ]);
  });

  it("hashes match the scripts as parseIndex serializes them", () => {
    const served = cheerio.load(html).html();
    const servedBodies = [
      ...served.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g),
    ]
      .filter(([tag]) => !/src=|application\//.test(tag.split(">")[0]))
      .map(([, body]) => sha256(body));

    assert.deepEqual(inlineScriptHashes(html), servedBodies);
  });

  it("builds the directives from the script hashes and env hosts", () => {
    const directives = contentSecurityPolicyDirectives(
      {
        API_DOMAIN: "https://mirlo.example/",
        S3_ENDPOINT: "http://garage:3900",
        S3_PUBLIC_ENDPOINT: "https://s3.example/bucket",
        VITE_UMAMI_WEBSITE_ID: "abc",
        VITE_UMAMI_SRC: "https://stats.example/script.js",
        VITE_TRANSIFEX_TOKEN: "token",
      },
      ["'sha256-abc'"]
    );

    assert.deepEqual(directives["script-src"], [
      "'self'",
      "'sha256-abc'",
      "https://js.stripe.com",
      "https://*.js.stripe.com",
      "https://maps.googleapis.com",
      "https://challenges.cloudflare.com",
      "https://stats.example",
    ]);
    assert.deepEqual(directives["connect-src"], [
      "'self'",
      "data:",
      "https://mirlo.example",
      "https://s3.example",
      "https://api.stripe.com",
      "https://maps.googleapis.com",
      "https://stats.example",
      "https://cds.svc.transifex.net",
      "https://cds.static.transifex.net",
    ]);
    assert.deepEqual(directives["frame-src"], ["'self'", "https:"]);
    assert.deepEqual(directives["object-src"], ["'none'"]);
    assert.deepEqual(directives["report-uri"], ["/v1/cspReports"]);
  });

  it("leaves out hosts whose env vars aren't set", () => {
    const directives = contentSecurityPolicyDirectives({}, []);
    assert.deepEqual(directives["connect-src"], [
      "'self'",
      "data:",
      "https://api.stripe.com",
      "https://maps.googleapis.com",
    ]);
    assert.deepEqual(directives["script-src"], [
      "'self'",
      "https://js.stripe.com",
      "https://*.js.stripe.com",
      "https://maps.googleapis.com",
      "https://challenges.cloudflare.com",
    ]);
  });

  it("sends the policy as a report-only header", async () => {
    const app = express();
    app.use(reportOnlyContentSecurityPolicy);
    app.use((_req, res) => {
      res.send("ok");
    });

    const response = await request(app).get("/");

    assert.equal(response.headers["content-security-policy"], undefined);
    const policy = response.headers["content-security-policy-report-only"];
    assert.ok(policy.startsWith("default-src 'self';script-src 'self'"));
    assert.ok(policy.includes("object-src 'none'"));
    assert.ok(policy.endsWith("report-uri /v1/cspReports"));
  });

  it("adds a fresh nonce to script-src on every response", async () => {
    const app = express();
    app.use(reportOnlyContentSecurityPolicy);
    app.use((_req, res) => {
      res.send("ok");
    });

    const nonceOf = (policy: string) =>
      policy
        .split(";")
        .find((directive) => directive.startsWith("script-src "))
        ?.match(/'nonce-([A-Za-z0-9+/=]{24})'/)?.[1];

    const first = await request(app).get("/");
    const second = await request(app).get("/");
    const firstNonce = nonceOf(
      first.headers["content-security-policy-report-only"]
    );
    const secondNonce = nonceOf(
      second.headers["content-security-policy-report-only"]
    );

    assert.ok(firstNonce);
    assert.ok(secondNonce);
    assert.notEqual(firstNonce, secondNonce);
  });
});
