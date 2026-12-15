import assert from "node:assert";
import { randomUUID } from "node:crypto";
import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";
import prisma from "@mirlo/prisma";
import { clearTables, createProfile, createUser } from "../../utils";

import { requestApp } from "../utils";

describe("artists/{id]/follow", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  describe("POST", () => {
    beforeEach(async () => {
      try {
        await clearTables();
      } catch (e) {
        console.error(e);
      }
    });

    it("should 404 if an artist doesn't exist", async () => {
      const response = await requestApp
        .post(`artists/1/follow`)
        .set("Accept", "application/json");

      assert.equal(response.status, 404);
      assert.equal(response.body.error, "Artist not found");
    });

    it("should follow an artist", async () => {
      const { user: profileOwner } = await createUser({
        email: "test@test.com",
        emailConfirmationToken: null,
      });

      const { user: followerUser, accessToken } = await createUser({
        email: "follower@follower.com",
        emailConfirmationToken: null,
      });
      const profile = await createProfile(profileOwner.id);
      const response = await requestApp
        .post(`artists/${profile.id}/follow`)
        .set("Accept", "application/json")
        .set("Cookie", [`jwt=${accessToken}`]);

      assert.equal(response.body.results[0].userId, followerUser.id);
      assert.equal(response.status, 200);

      const subscription = await prisma.profileUserSubscription.findFirst({
        where: {
          userId: followerUser.id,
          profileSubscriptionTier: {
            profileId: profile.id,
          },
        },
      });

      assert(subscription);
    });

    const setUpFollowWithoutEmail = async (deletedAt: Date | null) => {
      const { user: profileOwner } = await createUser({
        email: "test@test.com",
        emailConfirmationToken: null,
      });
      const { user: follower, accessToken } = await createUser({
        email: "follower@follower.com",
        emailConfirmationToken: null,
      });
      const profile = await createProfile(profileOwner.id, {
        subscriptionTiers: {
          create: [{ name: "Follow", isDefaultTier: true }],
        },
      });
      const tier = await prisma.profileSubscriptionTier.findFirstOrThrow({
        where: { profileId: profile.id },
      });
      await prisma.profileUserSubscription.create({
        data: {
          userId: follower.id,
          profileSubscriptionTierId: tier.id,
          amount: 0,
          receiveEmail: false,
          deletedAt,
        },
      });
      return { profile, follower, accessToken };
    };

    it("should turn emails on for a follow that had them off", async () => {
      const { profile, follower, accessToken } =
        await setUpFollowWithoutEmail(null);

      const response = await requestApp
        .post(`artists/${profile.id}/follow`)
        .set("Accept", "application/json")
        .set("Cookie", [`jwt=${accessToken}`]);

      assert.equal(response.status, 200);
      const subscription =
        await prisma.profileUserSubscription.findFirstOrThrow({
          where: { userId: follower.id },
        });
      assert.equal(subscription.receiveEmail, true);
    });

    it("should turn emails on when re-following after an unfollow", async () => {
      const { profile, follower, accessToken } = await setUpFollowWithoutEmail(
        new Date()
      );

      const response = await requestApp
        .post(`artists/${profile.id}/follow`)
        .set("Accept", "application/json")
        .set("Cookie", [`jwt=${accessToken}`]);

      assert.equal(response.status, 200);
      const subscription =
        await prisma.profileUserSubscription.findFirstOrThrow({
          where: { userId: follower.id },
        });
      assert.equal(subscription.receiveEmail, true);
    });

    it("should only notify the artist the first time someone follows", async () => {
      const { user: profileOwner } = await createUser({
        email: "test@test.com",
        emailConfirmationToken: null,
      });
      const { accessToken } = await createUser({
        email: "follower@follower.com",
        emailConfirmationToken: null,
      });
      const profile = await createProfile(profileOwner.id);

      for (let i = 0; i < 2; i++) {
        await requestApp
          .post(`artists/${profile.id}/follow`)
          .set("Accept", "application/json")
          .set("Cookie", [`jwt=${accessToken}`]);
      }

      const notifications = await prisma.notification.count({
        where: {
          userId: profileOwner.id,
          notificationType: "USER_FOLLOWED_YOU",
        },
      });
      assert.equal(notifications, 1);
    });

    it("should keep a message without notifying an existing follower's artist again", async () => {
      const { user: profileOwner } = await createUser({
        email: "test@test.com",
        emailConfirmationToken: null,
      });
      const { user: follower, accessToken } = await createUser({
        email: "follower@follower.com",
        emailConfirmationToken: null,
      });
      const profile = await createProfile(profileOwner.id);

      await requestApp
        .post(`artists/${profile.id}/follow`)
        .send({ message: "First" })
        .set("Accept", "application/json")
        .set("Cookie", [`jwt=${accessToken}`]);
      await requestApp
        .post(`artists/${profile.id}/follow`)
        .send({ message: "Second" })
        .set("Accept", "application/json")
        .set("Cookie", [`jwt=${accessToken}`]);

      const notifications = await prisma.notification.count({
        where: {
          userId: profileOwner.id,
          notificationType: "USER_FOLLOWED_YOU",
        },
      });
      assert.equal(notifications, 1);
      const subscription =
        await prisma.profileUserSubscription.findFirstOrThrow({
          where: { userId: follower.id },
        });
      assert.equal(subscription.message, "First");
    });

    it("should create a follow confirmation when not logged in", async () => {
      const { user: profileOwner } = await createUser({
        email: "test@test.com",
        emailConfirmationToken: null,
      });

      await createUser({
        email: "follower@follower.com",
        emailConfirmationToken: null,
      });
      const profile = await createProfile(profileOwner.id);
      const response = await requestApp
        .post(`artists/${profile.id}/follow`)
        .send({
          email: "follower@follower.com",
        })
        .set("Accept", "application/json");

      assert.equal(response.status, 200);

      const subscription =
        await prisma.profileUserSubscriptionConfirmation.findFirst({
          where: {
            email: "follower@follower.com",
            profileId: profile.id,
          },
        });

      assert(subscription);
    });

    it("should create a follow confirmation when not logged in and user doesn't exist", async () => {
      const { user: profileOwner } = await createUser({
        email: "test@test.com",
        emailConfirmationToken: null,
      });

      const profile = await createProfile(profileOwner.id);
      const response = await requestApp
        .post(`artists/${profile.id}/follow`)
        .send({
          email: "follower@follower.com",
        })
        .set("Accept", "application/json");

      assert.equal(response.status, 200);

      const subscription =
        await prisma.profileUserSubscriptionConfirmation.findFirst({
          where: {
            email: "follower@follower.com",
            profileId: profile.id,
          },
        });

      assert(subscription);
    });

    it("should reject logged in users without a verified email", async () => {
      const { user: profileOwner } = await createUser({
        email: "test@test.com",
        emailConfirmationToken: null,
      });

      const { accessToken } = await createUser({
        email: "follower@follower.com",
        emailConfirmationToken: randomUUID(),
      });

      const profile = await createProfile(profileOwner.id);

      const response = await requestApp
        .post(`artists/${profile.id}/follow`)
        .set("Accept", "application/json")
        .set("Cookie", [`jwt=${accessToken}`]);

      assert.equal(response.status, 401);
      assert.equal(
        response.body.error,
        "Please verify your email before subscribing."
      );
    });

    it("should reject anonymous follow requests for unverified users", async () => {
      const { user: profileOwner } = await createUser({
        email: "test@test.com",
        emailConfirmationToken: null,
      });

      await createUser({
        email: "follower@follower.com",
        emailConfirmationToken: randomUUID(),
      });

      const profile = await createProfile(profileOwner.id);

      const response = await requestApp
        .post(`artists/${profile.id}/follow`)
        .send({
          email: "follower@follower.com",
        })
        .set("Accept", "application/json");

      assert.equal(response.status, 401);
      assert.equal(
        response.body.error,
        "Please verify your email before subscribing."
      );
    });
  });
  describe("PUT", () => {
    const setUp = async () => {
      const { user: profileOwner } = await createUser({
        email: "test@test.com",
        emailConfirmationToken: null,
      });
      const { user: follower, accessToken } = await createUser({
        email: "follower@follower.com",
        emailConfirmationToken: null,
      });
      const profile = await createProfile(profileOwner.id, {
        subscriptionTiers: {
          create: [{ name: "Follow", isDefaultTier: true }],
        },
      });
      return { profile, follower, accessToken };
    };

    const follow = async (userId: number, profileId: number) => {
      const tier = await prisma.profileSubscriptionTier.findFirstOrThrow({
        where: { profileId },
      });
      await prisma.profileUserSubscription.create({
        data: { userId, profileSubscriptionTierId: tier.id, amount: 0 },
      });
    };

    it("should turn emails off without unfollowing", async () => {
      const { profile, follower, accessToken } = await setUp();
      await follow(follower.id, profile.id);

      const response = await requestApp
        .put(`artists/${profile.id}/follow`)
        .send({ receiveEmail: false })
        .set("Accept", "application/json")
        .set("Cookie", [`jwt=${accessToken}`]);

      assert.equal(response.status, 200);
      const subscription =
        await prisma.profileUserSubscription.findFirstOrThrow({
          where: { userId: follower.id },
        });
      assert.equal(subscription.receiveEmail, false);
    });

    it("should 404 for an artist the user doesn't follow", async () => {
      const { profile, accessToken } = await setUp();

      const response = await requestApp
        .put(`artists/${profile.id}/follow`)
        .send({ receiveEmail: false })
        .set("Accept", "application/json")
        .set("Cookie", [`jwt=${accessToken}`]);

      assert.equal(response.status, 404);
    });

    it("should 404 for an artist the user unfollowed", async () => {
      const { profile, follower, accessToken } = await setUp();
      await follow(follower.id, profile.id);
      await prisma.profileUserSubscription.deleteMany({
        where: { userId: follower.id },
      });

      const response = await requestApp
        .put(`artists/${profile.id}/follow`)
        .send({ receiveEmail: false })
        .set("Accept", "application/json")
        .set("Cookie", [`jwt=${accessToken}`]);

      assert.equal(response.status, 404);
    });

    it("should 400 without a receiveEmail value", async () => {
      const { profile, follower, accessToken } = await setUp();
      await follow(follower.id, profile.id);

      const response = await requestApp
        .put(`artists/${profile.id}/follow`)
        .send({})
        .set("Accept", "application/json")
        .set("Cookie", [`jwt=${accessToken}`]);

      assert.equal(response.status, 400);
    });

    it("should 401 when not logged in", async () => {
      const { profile } = await setUp();

      const response = await requestApp
        .put(`artists/${profile.id}/follow`)
        .send({ receiveEmail: false })
        .set("Accept", "application/json");

      assert.equal(response.status, 401);
    });
  });
});
