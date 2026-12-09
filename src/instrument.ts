import * as Sentry from "@sentry/node";
import { nodeProfilingIntegration } from "@sentry/profiling-node";

if (process.env.SENTRY_DSN) {
  // Ensure to call this before importing any other modules!
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV,
    integrations: [
      Sentry.expressIntegration(),
      Sentry.consoleLoggingIntegration({ levels: ["warn", "error"] }),
      nodeProfilingIntegration(),
      Sentry.postgresIntegration(),
      Sentry.prismaIntegration(),
      Sentry.redisIntegration(),
    ],
    // Enables Tracing.
    // Set to 1.0 to capture 100% of spans for tracing.
    // We recommend reducing this value in production.
    tracesSampleRate: 0.1,
    // Enables Profiling for every 1/10 session.
    profileSessionSampleRate: 0.1,
    profileLifecycle: "trace",
  });
}
