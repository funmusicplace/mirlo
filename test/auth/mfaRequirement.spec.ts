import assert from "assert";

import prisma from "@mirlo/prisma";
import request from "supertest";

import { buildTokens } from "../../src/routers/auth/utils";
import { getClient } from "../../src/utils/getClient";
import { clearTables, createSiteSettings, createUser } from "../utils";

const authRequestApp = request(`${process.env.API_DOMAIN}/auth/`);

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
});
