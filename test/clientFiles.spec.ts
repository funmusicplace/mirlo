import assert from "assert";
import fs from "node:fs";
import http from "node:http";
import { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";

import express from "express";
import { after, before, describe, it } from "mocha";

import { serveClientFile } from "../src/clientFiles";

const rawGet = (port: number, rawPath: string) =>
  new Promise<{ status?: number; body: string; cacheControl?: string }>(
    (resolve, reject) => {
      http
        .get({ host: "127.0.0.1", port, path: rawPath }, (res) => {
          let body = "";
          res.on("data", (chunk) => (body += chunk));
          res.on("end", () =>
            resolve({
              status: res.statusCode,
              body,
              cacheControl: res.headers["cache-control"],
            })
          );
        })
        .on("error", reject);
    }
  );

describe("serveClientFile", () => {
  let tmp: string;
  let server: http.Server;
  let port: number;

  before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "client-files-"));
    const dist = path.join(tmp, "client", "dist");
    fs.mkdirSync(path.join(dist, "assets"), { recursive: true });
    fs.writeFileSync(path.join(dist, "assets", "app.js"), "app-bytes");
    fs.writeFileSync(path.join(tmp, "secret.json"), "secret-bytes");

    const app = express();
    app.use(serveClientFile(dist));
    server = app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    port = (server.address() as AddressInfo).port;
  });

  after(() => {
    server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("serves a file from the client dist directory", async () => {
    const res = await rawGet(port, "/assets/app.js");
    assert.equal(res.status, 200);
    assert.equal(res.body, "app-bytes");
  });

  it("404s for paths that climb out of the dist directory", async () => {
    for (const rawPath of [
      "/x.json/../../../secret.json",
      "/x.json/%2e%2e/%2e%2e/%2e%2e/secret.json",
    ]) {
      const res = await rawGet(port, rawPath);
      assert.equal(res.status, 404, rawPath);
      assert.doesNotMatch(res.body, /secret-bytes/);
      assert.equal(res.cacheControl, "no-store");
    }
  });

  it("doesn't cache errors other than a missing file", async () => {
    const res = await rawGet(port, "/assets/app.js%E0");
    assert.equal(res.status, 400);
    assert.equal(res.cacheControl, "no-store");
  });
});
