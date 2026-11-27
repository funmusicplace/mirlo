import { RequestHandler } from "express";
import helmet from "helmet";

const EMBEDDABLE_PATH = /^\/widget\//i;

const unlessEmbeddable =
  (middleware: RequestHandler): RequestHandler =>
  (req, res, next) =>
    EMBEDDABLE_PATH.test(req.path) ? next() : middleware(req, res, next);

export const securityHeaders: RequestHandler[] = [
  helmet.strictTransportSecurity({
    maxAge: 31536000,
    includeSubDomains: false,
  }),
  helmet.xContentTypeOptions(),
  helmet.referrerPolicy({ policy: "strict-origin-when-cross-origin" }),
  unlessEmbeddable(
    helmet.contentSecurityPolicy({
      useDefaults: false,
      directives: {
        defaultSrc: helmet.contentSecurityPolicy.dangerouslyDisableDefaultSrc,
        frameAncestors: ["'none'"],
      },
    })
  ),
  unlessEmbeddable(helmet.xFrameOptions({ action: "deny" })),
];
