import assert from "assert";

import prisma from "@mirlo/prisma";
import request from "supertest";

import { sendMailQueue } from "../../src/queues/send-mail-queue";
import { buildTokens } from "../../src/routers/auth/utils";
import { getClient } from "../../src/utils/getClient";
import { clearTables, createSiteSettings, createUser } from "../utils";

const authRequestApp = request(`${process.env.API_DOMAIN}/auth/`);
const requestApp = request(`${process.env.API_DOMAIN}/v1/`);

const createUnverifiedAdmin = async (email = "admin@test.com") => {
  const { user } = await createUser({ email, isAdmin: true });
  return { user, accessToken: buildTokens(user).accessToken };
};

const setRequirement = (accessToken: string, required: unknown) =>
  authRequestApp
    .put("mfa/requirement")
    .set("Cookie", [`jwt=${accessToken}`])
    .send({ required });

const requireSecondFactor = () =>
  prisma.settings.updateMany({ data: { adminSecondFactorRequired: true } });

const storedRequirement = async () =>
  (await prisma.settings.findFirst())?.adminSecondFactorRequired;

const queuedAlerts = async () =>
  (await sendMailQueue.getJobs(["waiting", "delayed"])).filter(
    (job) => job.data.template === "security-alert"
  ).length;

const jwtFrom = (response: request.Response) =>
  ([] as string[])
    .concat(response.headers["set-cookie"] ?? [])
    .find((cookie) => cookie.startsWith("jwt="))
    ?.split(";")[0]
    .slice("jwt=".length);

describe("auth/mfa/requirement", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  it("lets a password-only admin in by default", async () => {
    await createSiteSettings();
    const { accessToken } = await createUnverifiedAdmin();

    const status = await authRequestApp
      .get("mfa")
      .set("Cookie", [`jwt=${accessToken}`]);
    assert.equal(status.status, 200);
    assert.equal(status.body.result.verified, true);
    assert.equal(status.body.result.secondFactorRequired, false);
    assert.equal(await storedRequirement(), false);
  });

  it("cuts a password-only admin session off once the requirement is turned on", async () => {
    await createSiteSettings();
    const { accessToken } = await createUnverifiedAdmin();
    const getTasks = () =>
      requestApp.get("admin/tasks").set("Cookie", [`jwt=${accessToken}`]);

    assert.equal((await getTasks()).status, 200);
    assert.equal((await setRequirement(accessToken, true)).status, 200);
    assert.equal(await storedRequirement(), true);
    assert.equal((await getTasks()).status, 401);
  });

  it("refuses an unverified admin turning the requirement off", async () => {
    await createSiteSettings();
    await requireSecondFactor();
    const { accessToken } = await createUnverifiedAdmin();

    assert.equal((await setRequirement(accessToken, false)).status, 403);
    assert.equal(await storedRequirement(), true);
  });

  it("lets a verified admin turn the requirement off and back on", async () => {
    await createSiteSettings();
    await requireSecondFactor();
    const { accessToken } = await createUser({
      email: "admin@test.com",
      isAdmin: true,
    });

    assert.equal((await setRequirement(accessToken, false)).status, 200);
    assert.equal(await storedRequirement(), false);
    assert.equal((await setRequirement(accessToken, true)).status, 200);
    assert.equal(await storedRequirement(), true);
  });

  it("leaves an unchanged requirement alone", async () => {
    await createSiteSettings();
    const { accessToken } = await createUnverifiedAdmin();
    const alertsBefore = await queuedAlerts();

    assert.equal((await setRequirement(accessToken, false)).status, 200);
    assert.equal(await storedRequirement(), false);
    assert.equal(await queuedAlerts(), alertsBefore);
  });

  it("is admin-only and needs a boolean", async () => {
    await createSiteSettings();
    const { accessToken: userToken } = await createUser({
      email: "user@test.com",
    });
    assert.equal((await setRequirement(userToken, true)).status, 403);

    const { accessToken } = await createUnverifiedAdmin();
    assert.equal((await setRequirement(accessToken, "yes")).status, 400);
    assert.equal(await storedRequirement(), false);
  });

  ["mirlo.example", "localhost:8080"].forEach((applicationUrl) => {
    it(`has no security key origin when the site address is ${applicationUrl}`, async () => {
      await createSiteSettings();
      const { accessToken } = await createUnverifiedAdmin();
      const client = await getClient();
      await prisma.client.update({
        where: { id: client.id },
        data: { applicationUrl },
      });

      const status = await authRequestApp
        .get("mfa")
        .set("Cookie", [`jwt=${accessToken}`]);
      assert.equal(status.status, 200);
      assert.equal(status.body.result.webauthnOrigin, null);
    });
  });

  describe("a password-only admin with factors while the requirement is off", () => {
    const createAdminWithKey = async () => {
      const { user, accessToken } = await createUnverifiedAdmin();
      const credential = await prisma.webAuthnCredential.create({
        data: {
          userId: user.id,
          credentialId: "credential-1",
          publicKey: Buffer.from("key"),
          name: "YubiKey",
        },
      });
      return { user, accessToken, credential };
    };

    it("is sent to verify before managing factors", async () => {
      await createSiteSettings();
      const { accessToken } = await createAdminWithKey();

      const status = await authRequestApp
        .get("mfa")
        .set("Cookie", [`jwt=${accessToken}`]);
      assert.equal(status.status, 200);
      assert.equal(status.body.result.verified, false);
    });

    it("can't add, remove or regenerate anything", async () => {
      await createSiteSettings();
      const { user, accessToken, credential } = await createAdminWithKey();
      const asAdmin = (req: request.Test) =>
        req.set("Cookie", [`jwt=${accessToken}`]);

      assert.equal(
        (await asAdmin(authRequestApp.post("mfa/totp/setup"))).status,
        403
      );
      assert.equal(
        (
          await asAdmin(
            authRequestApp.post("mfa/webauthn/registration-options")
          )
        ).status,
        403
      );
      assert.equal(
        (await asAdmin(authRequestApp.post("mfa/recovery-codes"))).status,
        403
      );
      assert.equal(
        (await asAdmin(authRequestApp.delete(`mfa/webauthn/${credential.id}`)))
          .status,
        403
      );
      assert.equal(
        await prisma.webAuthnCredential.count({ where: { userId: user.id } }),
        1
      );
      assert.equal(
        await prisma.userRecoveryCode.count({ where: { userId: user.id } }),
        0
      );
    });
  });

  describe("removing the last second factor", () => {
    const createAdminWithOnlyFactor = async (
      factor: "authenticator" | "securityKey"
    ) => {
      const { user, accessToken } = await createUser({
        email: "admin@test.com",
        isAdmin: true,
        ...(factor === "authenticator"
          ? { totpSecret: "JBSWY3DPEHPK3PXP" }
          : {}),
      });
      const credential =
        factor === "securityKey"
          ? await prisma.webAuthnCredential.create({
              data: {
                userId: user.id,
                credentialId: "credential-1",
                publicKey: Buffer.from("key"),
                name: "YubiKey",
              },
            })
          : undefined;
      await prisma.userRecoveryCode.create({
        data: { userId: user.id, codeHash: "hash" },
      });
      const remove = () =>
        authRequestApp
          .delete(credential ? `mfa/webauthn/${credential.id}` : "mfa/totp")
          .set("Cookie", [`jwt=${accessToken}`]);
      const factorsLeft = async () =>
        (await prisma.webAuthnCredential.count({
          where: { userId: user.id },
        })) +
        ((
          await prisma.user.findFirst({
            where: { id: user.id },
            omit: { totpSecret: false },
          })
        )?.totpSecret
          ? 1
          : 0);
      const recoveryCodesLeft = () =>
        prisma.userRecoveryCode.count({ where: { userId: user.id } });
      return { remove, factorsLeft, recoveryCodesLeft, accessToken };
    };

    (["authenticator", "securityKey"] as const).forEach((factor) => {
      it(`refuses to remove the only ${factor} while the requirement is on`, async () => {
        await createSiteSettings();
        await requireSecondFactor();
        const { remove, factorsLeft, recoveryCodesLeft } =
          await createAdminWithOnlyFactor(factor);

        assert.equal((await remove()).status, 400);
        assert.equal(await factorsLeft(), 1);
        assert.equal(await recoveryCodesLeft(), 1);
      });

      it(`removes the only ${factor} while the requirement is off`, async () => {
        await createSiteSettings();
        const { remove, factorsLeft } = await createAdminWithOnlyFactor(factor);

        assert.equal((await remove()).status, 200);
        assert.equal(await factorsLeft(), 0);
      });

      it(`stops counting the old verification once the only ${factor} is removed`, async () => {
        await createSiteSettings();
        const { remove, accessToken } = await createAdminWithOnlyFactor(factor);

        const removed = await remove();
        assert.equal(removed.status, 200);
        await requireSecondFactor();

        const tasks = await requestApp
          .get("admin/tasks")
          .set("Cookie", [`jwt=${jwtFrom(removed) ?? accessToken}`]);
        assert.equal(tasks.status, 401);
      });
    });
  });
});
