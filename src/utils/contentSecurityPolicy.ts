import crypto from "node:crypto";

import * as cheerio from "cheerio";
import { RequestHandler } from "express";
import helmet from "helmet";
import { compact, mapValues, uniq } from "lodash";

import { readIndexHtml } from "../parseIndex";

const EXECUTABLE_SCRIPT_TYPES = [
  "",
  "module",
  "text/javascript",
  "application/javascript",
];

export const inlineScriptHashes = (html: string) => {
  const $ = cheerio.load(html);
  return uniq(
    $("script:not([src])")
      .filter((_, el) =>
        EXECUTABLE_SCRIPT_TYPES.includes(
          ($(el).attr("type") ?? "").trim().toLowerCase()
        )
      )
      .map(
        (_, el) =>
          `'sha256-${crypto
            .createHash("sha256")
            .update($(el).html() ?? "")
            .digest("base64")}'`
      )
      .get()
  );
};

const originOf = (url: string | undefined) => {
  if (!url) {
    return undefined;
  }
  try {
    return new URL(url).origin;
  } catch {
    return undefined;
  }
};

export const contentSecurityPolicyDirectives = (
  env: NodeJS.ProcessEnv,
  scriptHashes: string[]
) => {
  const api = originOf(env.API_DOMAIN);
  const storage = originOf(env.S3_PUBLIC_ENDPOINT ?? env.S3_ENDPOINT);
  const umami = env.VITE_UMAMI_WEBSITE_ID
    ? originOf(env.VITE_UMAMI_SRC ?? "https://stats.mirlo.space/script.js")
    : undefined;
  const transifex = env.VITE_TRANSIFEX_TOKEN
    ? ["https://cds.svc.transifex.net", "https://cds.static.transifex.net"]
    : [];

  const directives: Record<string, (string | undefined)[]> = {
    "default-src": ["'self'"],
    "script-src": [
      "'self'",
      ...scriptHashes,
      "https://js.stripe.com",
      "https://*.js.stripe.com",
      "https://maps.googleapis.com",
      "https://challenges.cloudflare.com",
      umami,
    ],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "https:", "data:", "blob:"],
    "font-src": ["'self'", "https:", "data:"],
    "media-src": ["'self'", "blob:", api, storage],
    "connect-src": [
      "'self'",
      "data:",
      api,
      storage,
      "https://api.stripe.com",
      "https://maps.googleapis.com",
      umami,
      ...transifex,
    ],
    "worker-src": ["'self'", "blob:"],
    "frame-src": ["'self'", "https:"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "report-uri": ["/v1/cspReports"],
  };

  return mapValues(directives, (sources) => uniq(compact(sources)));
};

let cachedMiddleware: RequestHandler | undefined;

export const reportOnlyContentSecurityPolicy: RequestHandler = (
  req,
  res,
  next
) => {
  if (!cachedMiddleware) {
    const html = readIndexHtml();
    const directives = contentSecurityPolicyDirectives(
      process.env,
      html ? inlineScriptHashes(html) : []
    );
    cachedMiddleware = helmet.contentSecurityPolicy({
      useDefaults: false,
      reportOnly: true,
      directives: {
        ...directives,
        "script-src": [
          ...directives["script-src"],
          () => `'nonce-${crypto.randomBytes(16).toString("base64")}'`,
        ],
      },
    });
  }
  return cachedMiddleware(req, res, next);
};
