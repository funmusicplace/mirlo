import { Request, Response } from "express";
import { rateLimit } from "express-rate-limit";

import logger from "../../logger";

const reportLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: true,
});

const withoutQuery = (url: unknown) => {
  if (typeof url !== "string") {
    return undefined;
  }
  try {
    const parsed = new URL(url);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return url;
  }
};

export default function () {
  const operations = {
    POST: [reportLimiter, POST],
  };

  async function POST(req: Request, res: Response) {
    const report = req.body?.["csp-report"];
    if (report && typeof report === "object") {
      logger.warn(
        `csp-violation: ${JSON.stringify({
          documentUri: withoutQuery(report["document-uri"]),
          directive:
            report["effective-directive"] ?? report["violated-directive"],
          blockedUri: withoutQuery(report["blocked-uri"]),
          sourceFile: withoutQuery(report["source-file"]),
          lineNumber: report["line-number"],
          disposition: report.disposition,
        })}`
      );
    }
    res.sendStatus(204);
  }

  POST.apiDoc = {
    summary:
      "Receives Content-Security-Policy violation reports sent by browsers",
    parameters: [
      {
        in: "body",
        name: "report",
        required: false,
        schema: {
          type: "object",
          additionalProperties: true,
        },
      },
    ],
    responses: {
      204: {
        description: "The report was logged",
      },
    },
  };

  return operations;
}
