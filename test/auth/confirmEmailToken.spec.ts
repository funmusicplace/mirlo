import assert from "assert";

import prisma from "@mirlo/prisma";
import { Request, Response } from "express";
import sinon from "sinon";

import { sendMailQueue } from "../../src/queues/send-mail-queue";
import confirmEmailToken from "../../src/routers/auth/confirmEmailToken";
import signup from "../../src/routers/auth/signup";
import {
  clearTables,
  createArtist,
  createSiteSettings,
  createUser,
} from "../utils";

describe("auth/confirmEmailToken", () => {
  const mockRes = () => {
    const res = {
      status: sinon.stub(),
      json: sinon.stub(),
      cookie: sinon.stub(),
    };
    res.status.returns(res);
    res.cookie.returns(res);
    return res as unknown as Response;
  };

  beforeEach(async () => {
    await clearTables();
    sinon.stub(sendMailQueue, "add").resolves();
  });

  afterEach(() => {
    sinon.restore();
  });

  it("subscribes a mailing-list signup to the instance profile once they confirm", async () => {
    const { user: owner } = await createUser({ email: "owner@example.com" });
    const instanceProfile = await createArtist(owner.id);
    await createSiteSettings({
      instanceCustomization: { artistId: instanceProfile.id },
    });
    const client = await prisma.client.create({
      data: { applicationUrl: "test", applicationName: "test" },
    });
    const email = "fan@example.com";
    const signupNext = sinon.stub();

    await signup(
      {
        body: {
          email,
          password: "password",
          name: "Fan",
          receiveMailingList: true,
        },
      } as Request,
      mockRes(),
      signupNext
    );

    const fan = await prisma.user.findFirstOrThrow({
      where: { email },
      omit: { emailConfirmationToken: false },
    });
    const subscriptionsOf = () =>
      prisma.profileUserSubscription.findMany({
        where: {
          userId: fan.id,
          profileSubscriptionTier: { profileId: instanceProfile.id },
        },
      });
    assert.equal((await subscriptionsOf()).length, 0);

    const next = sinon.stub();
    await confirmEmailToken(
      {
        body: {
          token: fan.emailConfirmationToken,
          userId: fan.id,
          client: client.id,
        },
      } as Request,
      mockRes(),
      next
    );

    assert(next.notCalled);
    assert.equal((await subscriptionsOf()).length, 1);
  });
});
