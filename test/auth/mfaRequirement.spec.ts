import assert from "assert";

import prisma from "@mirlo/prisma";
import request from "supertest";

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

const storedRequirement = async () =>
  (await prisma.settings.findFirst())?.adminSecondFactorRequired;

describe("auth/mfa/requirement", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  it("lets the first admin opt out before anyone has a second factor", async () => {
    await createSiteSettings();
    const { accessToken } = await createUnverifiedAdmin();

    const status = await authRequestApp
      .get("mfa")
      .set("Cookie", [`jwt=${accessToken}`]);
    assert.equal(status.status, 200);
    assert.equal(status.body.result.verified, false);
    assert.equal(status.body.result.canDecideRequirement, true);
    assert.equal(status.body.result.secondFactorRequired, true);

    const response = await setRequirement(accessToken, false);
    assert.equal(response.status, 200);
    assert.equal(await storedRequirement(), false);

    const after = await authRequestApp
      .get("mfa")
      .set("Cookie", [`jwt=${accessToken}`]);
    assert.equal(after.body.result.verified, true);
    assert.equal(after.body.result.secondFactorRequired, false);
    assert.equal(after.body.result.canDecideRequirement, false);
  });

  it("leaves an unchanged requirement alone without verifying", async () => {
    await createSiteSettings();
    const { accessToken } = await createUnverifiedAdmin();

    const response = await setRequirement(accessToken, true);
    assert.equal(response.status, 200);
    assert.equal(await storedRequirement(), true);

    const status = await authRequestApp
      .get("mfa")
      .set("Cookie", [`jwt=${accessToken}`]);
    assert.equal(status.body.result.verified, false);
    assert.equal(status.body.result.canDecideRequirement, true);
  });

  it("accepts a second no after another admin already opted out", async () => {
    await createSiteSettings();
    const { accessToken: first } = await createUnverifiedAdmin();
    const { accessToken: second } = await createUnverifiedAdmin(
      "second-admin@test.com"
    );

    assert.equal((await setRequirement(first, false)).status, 200);
    assert.equal((await setRequirement(second, false)).status, 200);
    assert.equal(await storedRequirement(), false);
  });

  it("refuses an unverified opt-out once any admin has a second factor", async () => {
    await createSiteSettings();
    await createUser({
      email: "other-admin@test.com",
      isAdmin: true,
      totpSecret: "JBSWY3DPEHPK3PXP",
    });
    const { accessToken } = await createUnverifiedAdmin();

    const status = await authRequestApp
      .get("mfa")
      .set("Cookie", [`jwt=${accessToken}`]);
    assert.equal(status.body.result.canDecideRequirement, false);

    const response = await setRequirement(accessToken, false);
    assert.equal(response.status, 403);
    assert.equal(await storedRequirement(), true);
  });

  it("lets a verified admin turn the requirement off and back on", async () => {
    await createSiteSettings();
    const { accessToken } = await createUser({
      email: "admin@test.com",
      isAdmin: true,
    });

    assert.equal((await setRequirement(accessToken, false)).status, 200);
    assert.equal(await storedRequirement(), false);
    assert.equal((await setRequirement(accessToken, true)).status, 200);
    assert.equal(await storedRequirement(), true);
  });

  it("is admin-only and needs a boolean", async () => {
    await createSiteSettings();
    const { accessToken: userToken } = await createUser({
      email: "user@test.com",
    });
    assert.equal((await setRequirement(userToken, false)).status, 403);

    const { accessToken } = await createUnverifiedAdmin();
    assert.equal((await setRequirement(accessToken, "no")).status, 400);
    assert.equal(await storedRequirement(), true);
  });

  it("still serves the status when the site address has no scheme", async () => {
    await createSiteSettings();
    const { accessToken } = await createUnverifiedAdmin();
    const client = await getClient();
    await prisma.client.update({
      where: { id: client.id },
      data: { applicationUrl: "mirlo.example" },
    });

    const status = await authRequestApp
      .get("mfa")
      .set("Cookie", [`jwt=${accessToken}`]);
    assert.equal(status.status, 200);
    assert.equal(status.body.result.webauthnOrigin, null);
  });
  it("still asks when only a disabled or deleted admin has a second factor", async () => {
    await createSiteSettings();
    const { user: disabled } = await createUser({
      email: "disabled-admin@test.com",
      isAdmin: true,
      totpSecret: "JBSWY3DPEHPK3PXP",
    });
    await prisma.user.update({
      where: { id: disabled.id },
      data: { disabledAt: new Date() },
    });
    const { user: deleted } = await createUser({
      email: "deleted-admin@test.com",
      isAdmin: true,
      totpSecret: "JBSWY3DPEHPK3PXP",
    });
    await prisma.user.update({
      where: { id: deleted.id },
      data: { deletedAt: new Date() },
    });
    const { accessToken } = await createUnverifiedAdmin();

    const status = await authRequestApp
      .get("mfa")
      .set("Cookie", [`jwt=${accessToken}`]);
    assert.equal(status.body.result.canDecideRequirement, true);
  });

  it("lets a password-only admin session use admin routes only while the requirement is off", async () => {
    await createSiteSettings();
    await prisma.settings.updateMany({
      data: { adminSecondFactorRequired: false },
    });
    const { accessToken } = await createUnverifiedAdmin();
    const getTasks = () =>
      requestApp.get("admin/tasks").set("Cookie", [`jwt=${accessToken}`]);

    assert.equal((await getTasks()).status, 200);

    await prisma.settings.updateMany({
      data: { adminSecondFactorRequired: true },
    });
    assert.equal((await getTasks()).status, 401);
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
      return { remove, factorsLeft, recoveryCodesLeft };
    };

    (["authenticator", "securityKey"] as const).forEach((factor) => {
      it(`refuses to remove the only ${factor} while the requirement is on`, async () => {
        await createSiteSettings();
        const { remove, factorsLeft, recoveryCodesLeft } =
          await createAdminWithOnlyFactor(factor);

        assert.equal((await remove()).status, 400);
        assert.equal(await factorsLeft(), 1);
        assert.equal(await recoveryCodesLeft(), 1);
      });

      it(`removes the only ${factor} and its recovery codes while the requirement is off`, async () => {
        await createSiteSettings();
        await prisma.settings.updateMany({
          data: { adminSecondFactorRequired: false },
        });
        const { remove, factorsLeft, recoveryCodesLeft } =
          await createAdminWithOnlyFactor(factor);

        assert.equal((await remove()).status, 200);
        assert.equal(await factorsLeft(), 0);
        assert.equal(await recoveryCodesLeft(), 0);
      });
    });
  });
});
