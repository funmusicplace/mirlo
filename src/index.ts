import "./instrument";

import path from "node:path";

import { ExpressAdapter } from "@bull-board/express";
import { integrateFederation } from "@fedify/express";
import prisma from "@mirlo/prisma";
import cookieParser from "cookie-parser";
import * as dotenv from "dotenv";
import express from "express";
import { rateLimit } from "express-rate-limit";
import { Request, Response, NextFunction } from "express-serve-static-core";
import swaggerUi from "swagger-ui-express";

import { federation } from "./activityPub/federation";
import { findActivityPubAlternate } from "./activityPub/pageAlternate";
import {
  headersAreForActivityPub,
  isValidActivityPubEndpoint,
  rewriteOutboxUrl,
} from "./activityPub/utils";
import apiApp from "./api";
import "./auth/passport";
import { corsMiddleware } from "./auth/cors";
import {
  discoveryAlias,
  OIDC_MOUNT_PATH,
  oidcHandler,
} from "./auth/oidc/provider";
import {
  userAuthenticated,
  userHasPermission,
  userLoggedInWithoutRedirect,
} from "./auth/passport";
import { serveClientFile } from "./clientFiles";
import logger from "./logger";
import parseIndex, { parseIndexOptionsFor } from "./parseIndex";
import { imageQueue } from "./queues/processImages";
import { audioQueue } from "./queues/processTrackAudio";
import { scheduledTasksQueue } from "./queues/scheduled-tasks-queue";
import { sendMailQueue } from "./queues/send-mail-queue";
import auth from "./routers/auth";
import subsonicRouter from "./routers/subsonic";
import { serveStatic } from "./static";
import { reportOnlyContentSecurityPolicy } from "./utils/contentSecurityPolicy";
import errorHandler from "./utils/error";
import { setCdnUrl } from "./utils/images";
import { getCachedPage } from "./utils/pageCache";
import { parseTextQuery } from "./utils/plainInput";
import {
  attachRequestId,
  logHeavyRequests,
  sanitizeHeadersForLogs,
  sanitizeQueryForLogs,
} from "./utils/requestLogging";
import { securityHeaders } from "./utils/securityHeaders";
import { getSiteSettings } from "./utils/settings";
import {
  setBucketConfig,
  ensureAllBucketsExist,
  resolveBucketConfig,
} from "./utils/storage";
import { refreshStripeClient } from "./utils/stripe";
import { syncStripeConnectWebhookOnBoot } from "./utils/stripe/webhooks";
import { subsonicEnabled } from "./utils/subsonicCredentials";
import { startAvailableLanguagesRefresh } from "./utils/transifexLanguages";
import wellKnown from "./wellKnown";

const { createBullBoard } = require("@bull-board/api");
const { BullMQAdapter } = require("@bull-board/api/bullMQAdapter");

const queueDashboardAdapter = new ExpressAdapter();
queueDashboardAdapter.setBasePath("/admin/queues");
createBullBoard({
  queues: [
    new BullMQAdapter(imageQueue),
    new BullMQAdapter(audioQueue),
    new BullMQAdapter(sendMailQueue),
    new BullMQAdapter(scheduledTasksQueue),
  ],
  serverAdapter: queueDashboardAdapter,
});

dotenv.config();

const app = express();
const isDev = process.env.NODE_ENV === "development";

const formatMb = (bytes: number) => `${Math.round(bytes / 1024 / 1024)}MB`;

if (Boolean(process.env.DISABLE_HEARTBEAT) == false) {
  setInterval(() => {
    const mem = process.memoryUsage();
    logger.info(
      `memory:heartbeat: rss=${formatMb(mem.rss)} heapUsed=${formatMb(mem.heapUsed)} heapTotal=${formatMb(mem.heapTotal)} external=${formatMb(mem.external)}`
    );
  }, 30_000).unref();
}

app.disable("x-powered-by");
app.set("query parser", parseTextQuery);
// See https://github.com/express-rate-limit/express-rate-limit/wiki/Troubleshooting-Proxy-Issues
app.set("trust proxy", 2);

app.use(attachRequestId);
app.use(securityHeaders);
app.use(logHeavyRequests);

// Set a rate limiter on all auth endpoints to be only 50 requests a minute
const buildAuthLimiter = () =>
  isDev
    ? undefined
    : rateLimit({
        windowMs: 60 * 1000, // 1 minute
        limit: 50, // Limit each IP to 50 requests per `window`
        standardHeaders: true, // Return rate limit info in the `RateLimit-*` headers,
        skip: () => process.env.NODE_ENV === "test",
      });
const authLimiter = buildAuthLimiter();
const oidcTokenLimiter = buildAuthLimiter();

if (authLimiter) {
  app.use(`${OIDC_MOUNT_PATH}/auth`, authLimiter);
}
if (oidcTokenLimiter) {
  app.use(`${OIDC_MOUNT_PATH}/token`, oidcTokenLimiter);
}
app.use(OIDC_MOUNT_PATH, oidcHandler);
app.get(
  [
    "/.well-known/openid-configuration",
    "/.well-known/oauth-authorization-server",
  ],
  discoveryAlias
);

// Subsonic apps authenticate with request parameters and have no cookies, so
// the router answers CORS itself. Nothing under /subsonic reaches the cookie
// stack or the request logger below, which would log the credentials in the
// query string, and src/instrument.ts keeps them out of Sentry. Without
// SUBSONIC_SECRET the feature is off and every path answers 404
app.use(
  "/subsonic",
  ...(subsonicEnabled() ? [subsonicRouter] : []),
  (_req: Request, res: Response) => {
    res.sendStatus(404);
  }
);

app.use(corsMiddleware);
app.use(cookieParser());
// @fedify/express's fromERequest builds the request URL using req.host, which
// in Express returns the raw Host header including the port (e.g. "api:3000").
// Fedify's WebFinger domain check compares against that, so a resource like
// acct:user@api never matches api:3000.  req.hostname strips the port; patch
// req.host to use it so Fedify sees the hostname without port.
app.use((req, _res, next) => {
  const hostname = (req as any).hostname as string;
  Object.defineProperty(req, "host", {
    get: () => hostname,
    configurable: true,
  });
  next();
});
const federationMiddleware = integrateFederation(federation, () => undefined);
app.use((req, res, next) => {
  if (isValidActivityPubEndpoint(req.path)) {
    req.url = rewriteOutboxUrl(req.url);
    return federationMiddleware(req, res, next);
  }
  return next();
});
app.use(express.urlencoded({ extended: true }));

app.use(
  express.json({
    limit: "5mb",
    type: ["application/*+json", "application/json"],
    verify: (req, res, buf) => {
      // See https://stackoverflow.com/a/70951912/154392
      // @ts-ignore
      req.rawBody = buf.toString();
    },
  })
);

app.use("/v1", apiApp);

app.use(
  "/docs",
  // @ts-ignore
  swaggerUi.serve,
  swaggerUi.setup(undefined, {
    swaggerOptions: {
      url: `${process.env.API_DOMAIN ?? "http://localhost:3000"}/v1/api-docs`,
    },
  })
);

if (authLimiter) {
  app.use("/auth", authLimiter, auth);
} else {
  app.use("/auth", auth);
}

app.use(express.static("public", { maxAge: "1y", immutable: true }));

// Note: only the bucket is a route param — the object key contains slashes
// (e.g. trackgroup-covers/<id>-x600.webp), so serveStatic reads the rest of
// the path itself.
app.use("/images/:bucket", serveStatic);

// Bull Board can mutate queues (retry/clean/pause). Require an admin session
// in addition to the showQueueDashboard setting so enabling the board is not
// a public unauthenticated surface.
app.use(
  "/admin/queues",
  userAuthenticated,
  userHasPermission("admin"),
  async (req, res, next) => {
    const settings = await getSiteSettings();
    if (!(isDev || settings.showQueueDashboard)) {
      res.status(404).end();
      return;
    }
    next();
  },
  queueDashboardAdapter.getRouter()
);

app.use(wellKnown);

// This has to be the last thing used so that other things don't get over-written
app.use("/health", async (req, res) => {
  try {
    await prisma.user.findMany({ take: 1 });
    res.status(200).json({
      mirlo: "healthy chirp",
      commit: process.env.RENDER_GIT_COMMIT ?? null,
    });
  } catch (e) {
    console.error(`health check failed ${e}`);
    res.status(500);
  }
});

app.use((req, res, next) => {
  if (isDev) {
    next();
    return;
  }
  // Basic logging for requests that aren't handled by the API or auth.
  if (
    !req.path.includes("/assets/") &&
    !req.path.includes("/static/") &&
    !req.path.startsWith("/fonts/")
  ) {
    // Don't log requests to static assets
    const sanitizedHeaders = sanitizeHeadersForLogs(req.headers);
    logger.info(
      `front-end request: ${req.method} ${req.path} - ${JSON.stringify(sanitizeQueryForLogs(req.query))} - ${JSON.stringify(sanitizedHeaders)}`
    );
  }
  next();
});

const sendClientFile = serveClientFile(
  path.join(__dirname, "..", "client", "dist")
);

const NON_HTML_PATH_PARTS = [
  ".css",
  ".js",
  ".svg",
  ".png",
  ".jpg",
  ".ico",
  ".webp",
  ".md",
  ".pdf",
  ".woff",
  ".woff2",
  ".ttf",
  ".otf",
  "robots.txt",
  "llms.txt",
];

const NON_HTML_PATH_PREFIXES = ["/static/", "/v1"];

const isHtmlPageRequest = (reqPath: string): boolean =>
  (reqPath.includes("index.html") || reqPath.startsWith("/")) &&
  !NON_HTML_PATH_PARTS.some((part) => reqPath.includes(part)) &&
  !NON_HTML_PATH_PREFIXES.some((prefix) => reqPath.startsWith(prefix));

const htmlRateLimiter = isDev
  ? undefined
  : rateLimit({
      windowMs: 10 * 1000,
      limit: 30,
      standardHeaders: true,
      legacyHeaders: false,
      skip: (req) => Boolean(req.user),
      handler: (_req, res) => {
        res.status(429).send("Too many requests");
      },
    });

const staticRateLimiter = (req: Request, res: Response, next: NextFunction) => {
  if (!htmlRateLimiter || !isHtmlPageRequest(req.path)) {
    return next();
  }
  return htmlRateLimiter(req, res, next);
};

const htmlContentSecurityPolicy = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  if (!isHtmlPageRequest(req.path)) {
    return next();
  }
  return reportOnlyContentSecurityPolicy(req, res, next);
};

// This has to be the last thing used so that other things don't get over-written
app.use(
  "/",
  userLoggedInWithoutRedirect,
  staticRateLimiter,
  htmlContentSecurityPolicy,
  async (req, res, next) => {
    if (!res.headersSent) {
      if (req.path.startsWith("/v1")) {
        res.sendStatus(404);
      } else if (isHtmlPageRequest(req.path)) {
        if (headersAreForActivityPub(req.headers, "GET")) {
          const activityPubUrl = await findActivityPubAlternate(req.path);
          if (activityPubUrl) {
            res.setHeader("Cache-Control", "no-store");
            res.setHeader("Vary", "Accept");
            return res.redirect(303, activityPubUrl);
          }
        }
        // HTML pages must never be cached — they reference hashed asset filenames
        res.setHeader("Cache-Control", "no-store");
        const options = parseIndexOptionsFor(req.get("user-agent"));
        const html = req.user
          ? await parseIndex(req.path, req, options)
          : await getCachedPage(
              options.activityPubAlternate ? req.path : `no-ap:${req.path}`,
              () => parseIndex(req.path, undefined, options)
            );
        res.send(html);
      } else {
        return sendClientFile(req, res, next);
      }
    }
  }
);

app.use(errorHandler);

// Prevent unhandled async rejections (e.g. from Fedify's background queue)
// from crashing the process, especially during tests.
process.on("unhandledRejection", (reason) => {
  logger.error(`Unhandled promise rejection: ${reason}`);
});

app.listen(process.env.PORT, async () => {
  // Fire and forget: page renders read the cached list and fall back to the
  // client's built-in languages until (or unless) this succeeds.
  startAvailableLanguagesRefresh();
  const settings = await getSiteSettings();
  setCdnUrl(settings.cdnUrl ?? undefined);
  await refreshStripeClient();
  syncStripeConnectWebhookOnBoot();
  setBucketConfig(resolveBucketConfig(settings.bucketNames));
  ensureAllBucketsExist().catch((e) => {
    logger.error("Failed to eagerly create storage buckets on boot");
    logger.error(e);
  });
  console.info(`
🚀 Server ready at: ${process.env.API_DOMAIN}`);
});

export default app;
