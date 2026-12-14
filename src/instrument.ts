import * as Sentry from "@sentry/node";
import { nodeProfilingIntegration } from "@sentry/profiling-node";

if (process.env.SENTRY_DSN) {
  // Ensure to call this before importing any other modules!
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV,
    // Redis spans record every argument of a Lua script, and BullMQ passes
    // job data, password reset tokens included, that way
    integrations: (defaults) => [
      ...defaults.filter(({ name }) => name !== "Redis"),
      Sentry.expressIntegration(),
      Sentry.consoleLoggingIntegration({ levels: ["warn", "error"] }),
      nodeProfilingIntegration(),
      Sentry.postgresIntegration(),
      Sentry.prismaIntegration(),
    ],
    // Request bodies hold passwords. Sentry's built-in denylist misses the
    // refresh cookie and the Referer, which carries the reset page's token
    dataCollection: {
      httpBodies: [],
      cookies: false,
      httpHeaders: { deny: ["referer"] },
    },
    // Enables Tracing.
    // Set to 1.0 to capture 100% of spans for tracing.
    // We recommend reducing this value in production.
    // The password reset link carries its token in the path
    tracesSampler: ({ normalizedRequest, inheritOrSampleWith }) =>
      /\/password-reset\/confirmation\//i.test(normalizedRequest?.url ?? "")
        ? 0
        : inheritOrSampleWith(0.1),
    // Enables Profiling for every 1/10 session.
    profileSessionSampleRate: 0.1,
    profileLifecycle: "trace",
  });
}
