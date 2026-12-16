import assert from "node:assert";
import { createHash } from "node:crypto";

import prisma from "@mirlo/prisma";
import { Request, Response } from "express";
import { describe, it } from "mocha";

import subsonicOperations from "../../../src/routers/v1/users/{userId}/subsonic";
import { serializeInstanceSettings } from "../../../src/serializers/instanceSettings";
import { AppError } from "../../../src/utils/error";
import { SettingsType } from "../../../src/utils/settings";
import {
  authenticateSubsonic,
  createSubsonicCredential,
  getSubsonicCredential,
  subsonicEnabled,
} from "../../../src/utils/subsonicCredentials";
import { clearTables, createProfile, createUser } from "../../utils";
import { requestApp } from "../utils";

const createListenerProfile = (userId: number, urlSlug = "listener") =>
  createProfile(userId, { type: "LISTENER", urlSlug });

describe("users/{userId}/subsonic", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  describe("GET", () => {
    it("should return null before credentials are generated", async () => {
      const { user, accessToken } = await createUser({
        email: "test@testcom",
      });

      const response = await requestApp
        .get(`users/${user.id}/subsonic`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.deepEqual(response.body, { result: null });
    });

    it("should refuse a different logged in user", async () => {
      const { user } = await createUser({ email: "owner@testcom" });
      const { accessToken } = await createUser({ email: "other@testcom" });

      for (const method of ["get", "post", "delete"] as const) {
        const response = await requestApp[method](`users/${user.id}/subsonic`)
          .set("Cookie", [`jwt=${accessToken}`])
          .set("Accept", "application/json");

        assert.equal(response.statusCode, 401, method);
      }
    });

    it("should refuse an admin on another user's credentials", async () => {
      const { user } = await createUser({ email: "owner@testcom" });
      await createListenerProfile(user.id);
      const credential = await createSubsonicCredential(user.id);
      const { accessToken } = await createUser({
        email: "admin@testcom",
        isAdmin: true,
      });

      for (const method of ["get", "post", "delete"] as const) {
        const response = await requestApp[method](`users/${user.id}/subsonic`)
          .set("Cookie", [`jwt=${accessToken}`])
          .set("Accept", "application/json");

        assert.equal(response.statusCode, 401, method);
      }

      assert.deepEqual(await getSubsonicCredential(user.id), credential);
    });
  });

  describe("POST", () => {
    it("should generate credentials and replace them on the next call", async () => {
      const { user, accessToken } = await createUser({
        email: "test@testcom",
      });
      await createListenerProfile(user.id);
      const path = `users/${user.id}/subsonic`;

      const first = await requestApp
        .post(path)
        .send({})
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(first.statusCode, 200);
      assert.equal(first.body.result.username, "listener");
      assert.match(first.body.result.password, /^[0-9a-f]{32}$/);
      assert.ok(first.body.result.serverUrl.endsWith("/subsonic"));

      const shown = await requestApp
        .get(path)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.deepEqual(shown.body, first.body);

      const second = await requestApp
        .post(path)
        .send({})
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(second.statusCode, 200);
      assert.notEqual(second.body.result.password, first.body.result.password);
    });

    it("should refuse a user without a listener profile", async () => {
      const { user, accessToken } = await createUser({
        email: "test@testcom",
      });
      await createProfile(user.id, { urlSlug: "an-artist" });

      const response = await requestApp
        .post(`users/${user.id}/subsonic`)
        .send({})
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 400);
      assert.equal(await getSubsonicCredential(user.id), null);
    });
  });

  describe("DELETE", () => {
    it("should revoke the credentials", async () => {
      const { user, accessToken } = await createUser({
        email: "test@testcom",
      });
      const path = `users/${user.id}/subsonic`;
      await createListenerProfile(user.id);
      await createSubsonicCredential(user.id);

      const response = await requestApp
        .delete(path)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.deepEqual(response.body, { message: "success" });

      const shown = await requestApp
        .get(path)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.deepEqual(shown.body, { result: null });

      const again = await requestApp
        .delete(path)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(again.statusCode, 200);
    });
  });

  describe("authenticateSubsonic", () => {
    let userId: number;
    let profileId: number;
    let username: string;
    let password: string;

    const token = (salt: string) =>
      createHash("md5")
        .update(password + salt)
        .digest("hex");

    beforeEach(async () => {
      const { user } = await createUser({ email: "test@testcom" });
      userId = user.id;
      profileId = (await createListenerProfile(user.id)).id;
      ({ username, password } = await createSubsonicCredential(user.id));
    });

    it("should accept the password as sent", async () => {
      const result = await authenticateSubsonic({ u: username, p: password });

      assert.deepEqual(result, { userId });
    });

    it("should accept the password hex encoded", async () => {
      const result = await authenticateSubsonic({
        u: username,
        p: `enc:${Buffer.from(password).toString("hex")}`,
      });

      assert.deepEqual(result, { userId });
    });

    it("should accept a salted token", async () => {
      const result = await authenticateSubsonic({
        u: username,
        t: token("abc"),
        s: "abc",
      });

      assert.deepEqual(result, { userId });
    });

    it("should reject a wrong token or password with 40", async () => {
      assert.deepEqual(
        await authenticateSubsonic({ u: username, t: token("xyz"), s: "abc" }),
        { error: 40 }
      );
      assert.deepEqual(
        await authenticateSubsonic({ u: username, p: "wrong" }),
        { error: 40 }
      );
    });

    it("should accept the username in any case", async () => {
      const result = await authenticateSubsonic({ u: "Listener", p: password });

      assert.deepEqual(result, { userId });
    });

    it("should reject an unknown username with 40", async () => {
      for (const u of ["someone-else", `mirlo-${userId}`]) {
        assert.deepEqual(await authenticateSubsonic({ u, p: password }), {
          error: 40,
        });
      }
    });

    it("should reject the slug of a profile that isn't a listener profile", async () => {
      await createProfile(userId, { urlSlug: "my-band" });

      const result = await authenticateSubsonic({ u: "my-band", p: password });

      assert.deepEqual(result, { error: 40 });
    });

    it("should follow the listener profile's slug when it changes", async () => {
      await prisma.profile.update({
        where: { id: profileId },
        data: { urlSlug: "renamed" },
      });

      assert.deepEqual(
        await authenticateSubsonic({ u: username, p: password }),
        {
          error: 40,
        }
      );
      assert.deepEqual(
        await authenticateSubsonic({ u: "renamed", p: password }),
        {
          userId,
        }
      );
      assert.equal((await getSubsonicCredential(userId))?.username, "renamed");
    });

    it("should stop accepting the username once the listener profile is deleted", async () => {
      await prisma.profile.delete({ where: { id: profileId } });

      assert.deepEqual(
        await authenticateSubsonic({ u: username, p: password }),
        {
          error: 40,
        }
      );
      assert.equal(await getSubsonicCredential(userId), null);
    });

    it("should report a missing parameter with 10", async () => {
      assert.deepEqual(await authenticateSubsonic({ p: password }), {
        error: 10,
      });
      assert.deepEqual(
        await authenticateSubsonic({ u: username, t: token("abc") }),
        { error: 10 }
      );
    });

    it("should accept the password as an apiKey", async () => {
      const result = await authenticateSubsonic({ apiKey: password });

      assert.deepEqual(result, { userId });
    });

    it("should reject an apiKey sent with another credential with 43", async () => {
      const result = await authenticateSubsonic({
        apiKey: password,
        u: username,
      });

      assert.deepEqual(result, { error: 43 });
    });

    it("should reject an unknown apiKey with 44", async () => {
      const result = await authenticateSubsonic({ apiKey: "wrong" });

      assert.deepEqual(result, { error: 44 });
    });

    it("should treat a secret sealed under another SUBSONIC_SECRET as no credential", async () => {
      const original = process.env.SUBSONIC_SECRET;
      process.env.SUBSONIC_SECRET = `${original}-rotated`;

      try {
        assert.deepEqual(
          await authenticateSubsonic({ u: username, p: password }),
          { error: 40 }
        );
        assert.deepEqual(await authenticateSubsonic({ apiKey: password }), {
          error: 44,
        });
        assert.equal(await getSubsonicCredential(userId), null);
      } finally {
        process.env.SUBSONIC_SECRET = original;
      }
    });

    it("should reject a disabled user", async () => {
      await prisma.user.update({
        where: { id: userId },
        data: { disabledAt: new Date() },
      });

      assert.deepEqual(
        await authenticateSubsonic({ u: username, p: password }),
        { error: 40 }
      );
      assert.deepEqual(await authenticateSubsonic({ apiKey: password }), {
        error: 44,
      });
    });
  });

  describe("without SUBSONIC_SECRET", () => {
    it("should turn the feature off and answer 404", async () => {
      const original = process.env.SUBSONIC_SECRET;
      delete process.env.SUBSONIC_SECRET;

      try {
        assert.equal(subsonicEnabled(), false);
        assert.equal(
          serializeInstanceSettings({} as SettingsType).subsonic,
          false
        );
        const operations = subsonicOperations();
        for (const method of ["GET", "POST", "DELETE"] as const) {
          let captured: unknown;
          await operations[method][0](
            {} as Request,
            {} as Response,
            (error?: unknown) => {
              captured = error;
            }
          );
          assert.ok(captured instanceof AppError, method);
          assert.equal(captured.httpCode, 404, method);
        }
      } finally {
        if (original !== undefined) {
          process.env.SUBSONIC_SECRET = original;
        }
      }
    });
  });
});
