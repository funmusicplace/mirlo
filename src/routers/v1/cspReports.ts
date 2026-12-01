import express, { Request, Response } from "express";
import { rateLimit } from "express-rate-limit";
import { truncate } from "lodash";

import logger from "../../logger";

const reportLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: true,
});

const forLog = (value: unknown) =>
  typeof value === "string" ? truncate(value, { length: 200 }) : undefined;

const withoutQuery = (url: unknown) => {
  if (typeof url !== "string") {
    return undefined;
  }
  try {
    const parsed = new URL(url);
    return forLog(`${parsed.origin}${parsed.pathname}`);
  } catch {
    return forLog(url);
  }
};

const logReport = (req: Request, res: Response) => {
  const report = req.body?.["csp-report"];
  if (report && typeof report === "object") {
    logger.warn(
      `csp-violation: ${JSON.stringify({
        documentUri: withoutQuery(report["document-uri"]),
        directive: forLog(
          report["effective-directive"] ?? report["violated-directive"]
        ),
        blockedUri: withoutQuery(report["blocked-uri"]),
        sourceFile: withoutQuery(report["source-file"]),
        lineNumber: Number(report["line-number"]) || undefined,
        disposition: forLog(report.disposition),
      })}`
    );
  }
  res.sendStatus(204);
};

export default [
  express.json({ limit: "16kb", type: "application/csp-report" }),
  reportLimiter,
  logReport,
];
