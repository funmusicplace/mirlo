import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";
import sinon from "sinon";

import sendOutMonthlyReceipts, {
  AnnounceMonthlyReceiptsEmailType,
} from "../../src/jobs/send-out-monthly-receipts";
import { sendMailQueue } from "../../src/queues/send-mail-queue";
import { clearTables, createUser } from "../utils";

import prisma from "@mirlo/prisma";

import assert from "assert";

describe("send-out-monthly-receipts", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  afterEach(() => {
    sinon.restore();
  });

  it("should send out monthly receipt", async () => {
    const stub = sinon.stub(sendMailQueue, "add").resolves();

    const { user: artistUser } = await createUser({
      email: "artist@artist.com",
    });

    const { user: followerUser } = await createUser({
      email: "follower@follower.com",
      emailConfirmationToken: null,
    });

    const artist = await prisma.profile.create({
      data: {
        name: "Test artist",
        urlSlug: "test-artist",
        userId: artistUser.id,
        enabled: true,
        subscriptionTiers: {
          create: {
            name: "a tier",
          },
        },
      },
      include: {
        subscriptionTiers: true,
      },
    });

    await prisma.profileUserSubscription.create({
      data: {
        userId: followerUser.id,
        profileSubscriptionTierId: artist.subscriptionTiers[0].id,
        amount: 5,
        profileUserSubscriptionCharges: {
          create: {
            transaction: {
              create: {
                userId: followerUser.id,
                amount: 5,
                currency: "eur",
                paymentStatus: "COMPLETED",
              },
            },
          },
        },
      },
    });

    await sendOutMonthlyReceipts();

    assert.equal(stub.calledOnce, true);
    const data0 = stub.getCall(0).args[1];
    assert.equal(data0.template, "announce-monthly-receipts");
    assert.equal(data0.message.to, "follower@follower.com");
    const locals = data0.locals as AnnounceMonthlyReceiptsEmailType;

    assert.equal(locals.userSubscriptions.length, 1);
    assert.equal(locals.userSubscriptions[0].currency, "eur");
    assert.equal(locals.user.email, followerUser.email);
  });

  it("should not send out monthly receipt if amount is 0", async () => {
    const stub = sinon.stub(sendMailQueue, "add").resolves();

    const { user: artistUser } = await createUser({
      email: "artist@artist.com",
    });

    const { user: followerUser } = await createUser({
      email: "follower@follower.com",
      emailConfirmationToken: null,
    });

    const artist = await prisma.profile.create({
      data: {
        name: "Test artist",
        urlSlug: "test-artist",
        userId: artistUser.id,
        enabled: true,
        subscriptionTiers: {
          create: {
            name: "a tier",
          },
        },
      },
      include: {
        subscriptionTiers: true,
      },
    });

    await prisma.profileUserSubscription.create({
      data: {
        userId: followerUser.id,
        profileSubscriptionTierId: artist.subscriptionTiers[0].id,
        amount: 0,
      },
    });

    await sendOutMonthlyReceipts();

    assert.equal(stub.calledOnce, false);
  });

  it("should send out monthly receipt if some are greater than 0", async () => {
    const stub = sinon.stub(sendMailQueue, "add").resolves();

    const { user: artistUser } = await createUser({
      email: "artist@artist.com",
    });

    const { user: followerUser } = await createUser({
      email: "follower@follower.com",
      emailConfirmationToken: null,
    });

    const artist = await prisma.profile.create({
      data: {
        name: "Test artist",
        urlSlug: "test-artist",
        userId: artistUser.id,
        enabled: true,
        subscriptionTiers: {
          create: {
            name: "a tier",
          },
        },
      },
      include: {
        subscriptionTiers: true,
      },
    });

    const artist2 = await prisma.profile.create({
      data: {
        name: "Test artist",
        urlSlug: "test-artist-2",
        userId: artistUser.id,
        enabled: true,
        subscriptionTiers: {
          create: {
            name: "a tier",
          },
        },
      },
      include: {
        subscriptionTiers: true,
      },
    });

    await prisma.profileUserSubscription.create({
      data: {
        userId: followerUser.id,
        profileSubscriptionTierId: artist2.subscriptionTiers[0].id,
        amount: 5,
      },
    });

    await prisma.profileUserSubscription.create({
      data: {
        userId: followerUser.id,
        profileSubscriptionTierId: artist.subscriptionTiers[0].id,
        amount: 0,
      },
    });

    await sendOutMonthlyReceipts();

    assert.equal(stub.calledOnce, true);
    const data0 = stub.getCall(0).args[1];
    assert.equal(data0.template, "announce-monthly-receipts");
    assert.equal(data0.message.to, "follower@follower.com");
    const locals = data0.locals as AnnounceMonthlyReceiptsEmailType;
    assert.equal(locals.userSubscriptions[0].amount, 5);
    assert.equal(
      locals.userSubscriptions[0].artistSubscriptionTier.artistId,
      artist2.id
    );
    assert.equal(locals.userSubscriptions.length, 1);
    assert.equal(locals.user.email, followerUser.email);
  });

  it("should list cancelled subscriptions that haven't ended yet separately", async () => {
    const stub = sinon.stub(sendMailQueue, "add").resolves();

    const { user: artistUser } = await createUser({
      email: "artist@artist.com",
    });

    const { user: followerUser } = await createUser({
      email: "follower@follower.com",
      emailConfirmationToken: null,
    });

    const artist = await prisma.profile.create({
      data: {
        name: "Test artist",
        urlSlug: "test-artist",
        userId: artistUser.id,
        enabled: true,
        subscriptionTiers: {
          create: {
            name: "a tier",
          },
        },
      },
      include: {
        subscriptionTiers: true,
      },
    });

    const nextBillingDate = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
    await prisma.profileUserSubscription.create({
      data: {
        userId: followerUser.id,
        profileSubscriptionTierId: artist.subscriptionTiers[0].id,
        amount: 5,
        deleteReason: "USER_CANCELLED",
        nextBillingDate,
      },
    });

    await sendOutMonthlyReceipts();

    assert.equal(stub.calledOnce, true);
    const locals = stub.getCall(0).args[1]
      .locals as AnnounceMonthlyReceiptsEmailType;
    assert.equal(locals.userSubscriptions.length, 0);
    assert.equal(locals.cancelledSubscriptions.length, 1);
    assert.equal(
      locals.cancelledSubscriptions[0].artistSubscriptionTier.artistId,
      artist.id
    );
    assert.equal(
      new Date(locals.cancelledSubscriptions[0].nextBillingDate!).getTime(),
      nextBillingDate.getTime()
    );
  });
});
