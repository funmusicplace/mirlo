import * as Sentry from "@sentry/node";
import { nodeProfilingIntegration } from "@sentry/profiling-node";

// Subsonic apps send their credentials in the query string or form body of
// every request. Sentry leaves bodies out (see dataCollection) but reports
// the query string. Sentry builds the URL from headers the client sets, so
// any URL with a /subsonic segment counts, which takes in the credential
// routes under /v1/users. Express reads a backslash in the path as a slash,
// so either one delimits the segment. A request with no URL (one sent
// without a Host header) counts too
export const isSubsonicRequest = (request?: { url?: string }) =>
  request !== undefined &&
  (!request.url || /[/\\]subsonic(?:[/\\?#]|$)/i.test(request.url));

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
    // Neither the password reset link, which carries its token in the path,
    // nor anything that runs inside a /subsonic request is traced
    tracesSampler: ({ normalizedRequest, inheritOrSampleWith }) =>
      /\/password-reset\/confirmation\//i.test(normalizedRequest?.url ?? "") ||
      isSubsonicRequest(normalizedRequest)
        ? 0
        : inheritOrSampleWith(0.1),
    // An error from a /subsonic request goes out without the request
    beforeSend: (event) => {
      if (isSubsonicRequest(event.request)) {
        delete event.request;
      }
      return event;
    },
    // Enables Profiling for every 1/10 session.
    profileSessionSampleRate: 0.1,
    profileLifecycle: "trace",
  });
}
