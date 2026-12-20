import { NextFunction, Request, Response } from "express";

import logger from "./logger";

const LOW_NOISE_PROBE_PATHS = new Set([
  "/.env",
  "/.env.local",
  "/.env.production",
  "/.env-config.js",
  "/.git/config",
  "/.git/HEAD",
  "/.aws/credentials",
  "/wp-login.php",
  "/wp-admin",
  "/.ssh/sftp-config.json",
  "/.vscode/sftp.json",
  "/.anthropic/config.json",
  "/.openai/config.json",
  "/.cursor/mcp.json",
  "/.vscode/launch.json",
  "/.vscode/settings.json",
  "/.prettierrc.json",
  "/.eslintrc.json",
  "/.well-known/jwks.json",
  "/.well-known/host-meta.json",
]);

export const serveClientFile =
  (root: string) => (req: Request, res: Response, next: NextFunction) => {
    // Vite hashes /assets/ filenames on every build — safe to cache permanently
    // Other dist files (images, etc.) get 1 week with stale-while-revalidate
    if (req.path.startsWith("/assets/")) {
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    } else if (req.path === "/sw.js") {
      res.setHeader("Cache-Control", "no-cache");
    } else {
      res.setHeader(
        "Cache-Control",
        "public, max-age=604800, stale-while-revalidate=604800"
      );
    }

    res.sendFile(req.path, { root }, (err) => {
      if (!err) {
        return;
      }

      const fileErr = err as NodeJS.ErrnoException & { status?: number };

      if (fileErr.code === "ECONNABORTED") {
        return;
      }

      if (!res.headersSent) {
        // Override the Cache-Control set above — an error must never be
        // cached, otherwise Cloudflare will serve it for a year.
        res.setHeader("Cache-Control", "no-store");
      }

      if (
        fileErr.code === "ENOENT" ||
        fileErr.status === 404 ||
        fileErr.status === 403
      ) {
        // Not finding a file during build is expected so shouldn't generate error noise.
        if (req.path.startsWith("/assets/")) {
          logger.info(`asset not found: ${req.path}`);
        } else if (LOW_NOISE_PROBE_PATHS.has(req.path)) {
          logger.info(`probe path not found: ${req.path}`);
        }
        if (!res.headersSent) {
          res.sendStatus(404);
        }
        return;
      }

      next(err);
    });
  };
