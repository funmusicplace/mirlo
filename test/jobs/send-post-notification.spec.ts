import * as dotenv from "dotenv";

dotenv.config();
import assert from "assert";

import prisma from "@mirlo/prisma";
import { describe, it } from "mocha";
import pug from "pug";
import sinon from "sinon";

import sendPostNotification from "../../src/jobs/send-post-notification";
import { sendMailQueue } from "../../src/queues/send-mail-queue";
import { isValidUnfollowToken } from "../../src/utils/unfollowToken";
import { clearTables, createUser } from "../utils";

describe("send-post-notification", () => {
  let mailQueueStub: sinon.SinonStub;

  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
    mailQueueStub = sinon.stub(sendMailQueue, "add").resolves({} as any);
  });

  afterEach(() => {
    mailQueueStub.restore();
  });

  // ── Helpers ────────────────────────────────────────────────────────────────

  // A sentinel value meaning "omit emailConfirmationToken so the DB default UUID applies"
  const UNCONFIRMED = Symbol("UNCONFIRMED");

  async function createArtistWithSubscriber(
    subscriberEmail: string,
    subscriberOverrides: {
      emailConfirmationToken?: typeof UNCONFIRMED | null;
      deletedAt?: Date | null;
      stripeSubscriptionKey?: string;
    } = {}
  ) {
    const { user: artistUser } = await createUser({
      email: "artist@test.com",
      emailConfirmationToken: null,
    });
    const tokenOverride = subscriberOverrides.emailConfirmationToken;
    const { user: subscriber } = await createUser({
      email: subscriberEmail,
      // null = confirmed (explicit); UNCONFIRMED = let DB set uuid default
      ...(tokenOverride !== UNCONFIRMED && {
        emailConfirmationToken: tokenOverride ?? null,
      }),
      ...(subscriberOverrides.deletedAt !== undefined && {
        deletedAt: subscriberOverrides.deletedAt,
      }),
    });

    const artist = await prisma.profile.create({
      data: {
        name: "Test Artist",
        urlSlug: "test-artist",
        userId: artistUser.id,
        enabled: true,
        subscriptionTiers: { create: { name: "Fan tier" } },
      },
      include: { subscriptionTiers: true },
    });

    await prisma.profileUserSubscription.create({
      data: {
        userId: subscriber.id,
        profileSubscriptionTierId: artist.subscriptionTiers[0].id,
        amount: 5,
        stripeSubscriptionKey: subscriberOverrides.stripeSubscriptionKey,
      },
    });

    return { artist, subscriber };
  }

  async function createPublishedPost(
    profileId: number,
    overrides: Record<string, any> = {}
  ) {
    return prisma.post.create({
      data: {
        title: "Test Post",
        profileId,
        content: "Hello world",
        isDraft: false,
        isPublic: true,
        shouldSendEmail: true,
        urlSlug: "test-post",
        publishedAt: new Date(),
        hasAnnounceEmailBeenSent: false,
        ...overrides,
      },
    });
  }

  // ── Basic behaviour ────────────────────────────────────────────────────────

  it("queues an email for each confirmed subscriber", async () => {
    const { artist } = await createArtistWithSubscriber("sub@test.com");
    const post = await createPublishedPost(artist.id);

    await sendPostNotification({ data: { postId: post.id } });

    assert.strictEqual(mailQueueStub.callCount, 1);
    const [, jobData] = mailQueueStub.firstCall.args;
    assert.strictEqual(jobData.template, "announce-post-published");
    assert.strictEqual(jobData.message.to, "sub@test.com");
  });

  it("creates a NEW_ARTIST_POST notification in the DB", async () => {
    const { artist } = await createArtistWithSubscriber("sub@test.com");
    const post = await createPublishedPost(artist.id);

    await sendPostNotification({ data: { postId: post.id } });

    const notification = await prisma.notification.findFirst({
      where: { postId: post.id, notificationType: "NEW_ARTIST_POST" },
    });
    assert.ok(notification, "notification should exist");
  });

  it("marks the post as hasAnnounceEmailBeenSent after processing", async () => {
    const { artist } = await createArtistWithSubscriber("sub@test.com");
    const post = await createPublishedPost(artist.id);

    await sendPostNotification({ data: { postId: post.id } });

    const updated = await prisma.post.findUnique({ where: { id: post.id } });
    assert.strictEqual(updated?.hasAnnounceEmailBeenSent, true);
  });

  // ── Claim / idempotency (the triple-send regression) ──────────────────────

  it("only sends emails once when called twice sequentially for the same post", async () => {
    const { artist } = await createArtistWithSubscriber("sub@test.com");
    const post = await createPublishedPost(artist.id);

    // Simulates two BullMQ jobs created for the same post (e.g. cron fired
    // twice before hasAnnounceEmailBeenSent was set, or 3-attempt retry loop).
    await sendPostNotification({ data: { postId: post.id } });
    await sendPostNotification({ data: { postId: post.id } });

    assert.strictEqual(
      mailQueueStub.callCount,
      1,
      "email should be queued exactly once across both executions"
    );
  });

  it("skips immediately when post is already marked as sent", async () => {
    const { artist } = await createArtistWithSubscriber("sub@test.com");
    const post = await createPublishedPost(artist.id, {
      hasAnnounceEmailBeenSent: true,
    });

    await sendPostNotification({ data: { postId: post.id } });

    assert.strictEqual(mailQueueStub.callCount, 0);
  });

  it("links to an unsubscribe page whose token matches its email", async () => {
    const { artist } = await createArtistWithSubscriber("sub+tag@test.com");
    const post = await createPublishedPost(artist.id);

    await sendPostNotification({ data: { postId: post.id } });

    const [, jobData] = mailQueueStub.firstCall.args;
    const html = pug.renderFile("emails/announce-post-published/html.pug", {
      ...jobData.locals,
      t: (key: string) => key,
    });
    const href = html.match(/href="([^"]*\/unsubscribe\?[^"]*)"/)?.[1];
    assert.ok(href, "email should contain an unsubscribe link");
    const params = new URL(href.replaceAll("&amp;", "&")).searchParams;
    assert.strictEqual(params.get("email"), "sub+tag@test.com");
    assert.ok(
      isValidUnfollowToken(
        params.get("token") ?? "",
        params.get("email") ?? "",
        artist.id
      )
    );
  });

  it("uses a stable jobId per notification to support BullMQ deduplication", async () => {
    const { artist } = await createArtistWithSubscriber("sub@test.com");
    const post = await createPublishedPost(artist.id);

    await sendPostNotification({ data: { postId: post.id } });

    const [, , jobOptions] = mailQueueStub.firstCall.args;
    assert.ok(
      typeof jobOptions?.jobId === "string" &&
        jobOptions.jobId.startsWith(`announce-post-published-${post.id}-`),
      `jobId should be stable and scoped to postId, got: ${jobOptions?.jobId}`
    );
  });

  // ── Skip conditions ────────────────────────────────────────────────────────

  it("skips draft posts", async () => {
    const { artist } = await createArtistWithSubscriber("sub@test.com");
    const post = await createPublishedPost(artist.id, { isDraft: true });

    await sendPostNotification({ data: { postId: post.id } });

    assert.strictEqual(mailQueueStub.callCount, 0);
    const updated = await prisma.post.findUnique({ where: { id: post.id } });
    assert.strictEqual(updated?.hasAnnounceEmailBeenSent, false);
  });

  it("skips email queueing for posts with shouldSendEmail: false", async () => {
    const { artist } = await createArtistWithSubscriber("sub@test.com");
    const post = await createPublishedPost(artist.id, {
      shouldSendEmail: false,
    });

    await sendPostNotification({ data: { postId: post.id } });

    assert.strictEqual(mailQueueStub.callCount, 0);
  });

  // shouldSendEmail controls email delivery only; subscribers must still see
  // the post in their "Artists you follow" feed via an in-app notification.
  // See #2071.
  it("still creates in-app notifications when shouldSendEmail: false", async () => {
    const { artist, subscriber } =
      await createArtistWithSubscriber("sub@test.com");
    const post = await createPublishedPost(artist.id, {
      shouldSendEmail: false,
    });

    await sendPostNotification({ data: { postId: post.id } });

    const notification = await prisma.notification.findFirst({
      where: {
        postId: post.id,
        userId: subscriber.id,
        notificationType: "NEW_ARTIST_POST",
      },
    });
    assert.ok(notification, "in-app notification should be created");
    assert.strictEqual(notification?.deliveryMethod, "IN_APP");
  });

  it("marks shouldSendEmail: false posts as processed so the cron doesn't re-queue them", async () => {
    const { artist } = await createArtistWithSubscriber("sub@test.com");
    const post = await createPublishedPost(artist.id, {
      shouldSendEmail: false,
    });

    await sendPostNotification({ data: { postId: post.id } });

    const updated = await prisma.post.findUnique({ where: { id: post.id } });
    assert.strictEqual(updated?.hasAnnounceEmailBeenSent, true);
  });

  it("skips posts with empty content", async () => {
    const { artist } = await createArtistWithSubscriber("sub@test.com");
    const post = await createPublishedPost(artist.id, { content: "   " });

    await sendPostNotification({ data: { postId: post.id } });

    assert.strictEqual(mailQueueStub.callCount, 0);
  });

  it("returns without error when post does not exist", async () => {
    await sendPostNotification({ data: { postId: 999999 } });
    assert.strictEqual(mailQueueStub.callCount, 0);
  });

  // ── Subscriber filtering ───────────────────────────────────────────────────

  it("emails unconfirmed subscribers", async () => {
    const { artist } = await createArtistWithSubscriber(
      "unconfirmed@test.com",
      {
        emailConfirmationToken: UNCONFIRMED,
      }
    );
    const post = await createPublishedPost(artist.id);

    await sendPostNotification({ data: { postId: post.id } });

    assert.strictEqual(mailQueueStub.callCount, 1);
    const [, jobData] = mailQueueStub.firstCall.args;
    assert.strictEqual(jobData.message.to, "unconfirmed@test.com");
  });

  it("emails unconfirmed subscribers with a paid subscription", async () => {
    const { artist } = await createArtistWithSubscriber("guest@test.com", {
      emailConfirmationToken: UNCONFIRMED,
      stripeSubscriptionKey: "sub_test",
    });
    const post = await createPublishedPost(artist.id);

    await sendPostNotification({ data: { postId: post.id } });

    assert.strictEqual(mailQueueStub.callCount, 1);
    const [, jobData] = mailQueueStub.firstCall.args;
    assert.strictEqual(jobData.message.to, "guest@test.com");
  });

  // ── Resend ─────────────────────────────────────────────────────────────────

  it("resend only emails subscribers who weren't notified the first time", async () => {
    const { artist } = await createArtistWithSubscriber("sub@test.com");
    const post = await createPublishedPost(artist.id);
    await sendPostNotification({ data: { postId: post.id } });

    const { user: late } = await createUser({
      email: "late@test.com",
      emailConfirmationToken: null,
    });
    await prisma.profileUserSubscription.create({
      data: {
        userId: late.id,
        profileSubscriptionTierId: artist.subscriptionTiers[0].id,
        amount: 5,
      },
    });
    mailQueueStub.resetHistory();

    await sendPostNotification({ data: { postId: post.id, resend: true } });
    await sendPostNotification({ data: { postId: post.id, resend: true } });

    assert.strictEqual(mailQueueStub.callCount, 1);
    const [, jobData] = mailQueueStub.firstCall.args;
    assert.strictEqual(jobData.message.to, "late@test.com");
    const notifications = await prisma.notification.count({
      where: { postId: post.id, notificationType: "NEW_ARTIST_POST" },
    });
    assert.strictEqual(notifications, 2);
  });

  it("resend does nothing for a post that hasn't been sent yet", async () => {
    const { artist } = await createArtistWithSubscriber("sub@test.com");
    const post = await createPublishedPost(artist.id);

    await sendPostNotification({ data: { postId: post.id, resend: true } });

    assert.strictEqual(mailQueueStub.callCount, 0);
    const updated = await prisma.post.findUnique({ where: { id: post.id } });
    assert.strictEqual(updated?.hasAnnounceEmailBeenSent, false);
  });

  it("does not email deleted subscribers", async () => {
    const { artist } = await createArtistWithSubscriber("deleted@test.com", {
      deletedAt: new Date(),
    });
    const post = await createPublishedPost(artist.id);

    await sendPostNotification({ data: { postId: post.id } });

    assert.strictEqual(mailQueueStub.callCount, 0);
  });

  it("deduplicates subscribers who appear in multiple tiers", async () => {
    const { user: artistUser } = await createUser({
      email: "artist2@test.com",
      emailConfirmationToken: null,
    });
    const { user: subscriber } = await createUser({
      email: "multi@test.com",
      emailConfirmationToken: null,
    });

    const artist = await prisma.profile.create({
      data: {
        name: "Multi Tier Artist",
        urlSlug: "multi-tier-artist",
        userId: artistUser.id,
        enabled: true,
        subscriptionTiers: {
          create: [{ name: "Tier A" }, { name: "Tier B" }],
        },
      },
      include: { subscriptionTiers: true },
    });

    // Subscribe the same user to both tiers
    for (const tier of artist.subscriptionTiers) {
      await prisma.profileUserSubscription.create({
        data: {
          userId: subscriber.id,
          profileSubscriptionTierId: tier.id,
          amount: 5,
        },
      });
    }

    const post = await createPublishedPost(artist.id);

    await sendPostNotification({ data: { postId: post.id } });

    // Despite two subscriptions, only one email should be queued
    assert.strictEqual(mailQueueStub.callCount, 1);
  });

  // ── Minimum subscription tier gating ───────────────────────────────────────

  async function createArtistWithTiers() {
    const { user: artistUser } = await createUser({
      email: "tiered-artist@test.com",
      emailConfirmationToken: null,
    });

    const artist = await prisma.profile.create({
      data: {
        name: "Tiered Artist",
        urlSlug: "tiered-artist",
        userId: artistUser.id,
        enabled: true,
        subscriptionTiers: {
          create: [
            { name: "Free", minAmount: 0, isDefaultTier: true },
            { name: "Paid", minAmount: 500 },
          ],
        },
      },
      include: { subscriptionTiers: true },
    });

    const freeTier = artist.subscriptionTiers.find((t) => t.minAmount === 0)!;
    const paidTier = artist.subscriptionTiers.find((t) => t.minAmount === 500)!;

    return { artist, freeTier, paidTier };
  }

  async function subscribeUser(email: string, tierId: number, amount: number) {
    const { user } = await createUser({ email, emailConfirmationToken: null });
    await prisma.profileUserSubscription.create({
      data: { userId: user.id, profileSubscriptionTierId: tierId, amount },
    });
    return user;
  }

  it("does not email free/default-tier followers when a minimum tier is set", async () => {
    const { artist, freeTier, paidTier } = await createArtistWithTiers();
    await subscribeUser("free-follower@test.com", freeTier.id, 0);
    await subscribeUser("paid-subscriber@test.com", paidTier.id, 500);

    const post = await createPublishedPost(artist.id, {
      minimumSubscriptionTierId: paidTier.id,
    });

    await sendPostNotification({ data: { postId: post.id } });

    assert.strictEqual(mailQueueStub.callCount, 1);
    const [, jobData] = mailQueueStub.firstCall.args;
    assert.strictEqual(jobData.message.to, "paid-subscriber@test.com");
  });

  it("emails subscribers whose paid amount meets the minimum tier", async () => {
    const { artist, paidTier } = await createArtistWithTiers();
    await subscribeUser("paid-subscriber@test.com", paidTier.id, 500);

    const post = await createPublishedPost(artist.id, {
      minimumSubscriptionTierId: paidTier.id,
    });

    await sendPostNotification({ data: { postId: post.id } });

    assert.strictEqual(mailQueueStub.callCount, 1);
  });

  it("does not email subscribers below the minimum tier amount", async () => {
    const { artist, paidTier } = await createArtistWithTiers();
    // Subscribed to the paid tier, but paying below its minAmount (e.g. a
    // variable-amount tier where they picked a lower price).
    await subscribeUser("underpaid@test.com", paidTier.id, 100);

    const post = await createPublishedPost(artist.id, {
      minimumSubscriptionTierId: paidTier.id,
    });

    await sendPostNotification({ data: { postId: post.id } });

    assert.strictEqual(mailQueueStub.callCount, 0);
  });

  it("emails subscribers explicitly granted via postSubscriptionTiers even below the minimum tier", async () => {
    const { artist, freeTier, paidTier } = await createArtistWithTiers();
    await subscribeUser("free-follower@test.com", freeTier.id, 0);

    const post = await createPublishedPost(artist.id, {
      minimumSubscriptionTierId: paidTier.id,
      postSubscriptionTiers: {
        create: [{ profileSubscriptionTierId: freeTier.id }],
      },
    });

    await sendPostNotification({ data: { postId: post.id } });

    assert.strictEqual(mailQueueStub.callCount, 1);
    const [, jobData] = mailQueueStub.firstCall.args;
    assert.strictEqual(jobData.message.to, "free-follower@test.com");
  });

  it("emails all followers when no minimum tier is set", async () => {
    const { artist, freeTier, paidTier } = await createArtistWithTiers();
    await subscribeUser("free-follower@test.com", freeTier.id, 0);
    await subscribeUser("paid-subscriber@test.com", paidTier.id, 500);

    const post = await createPublishedPost(artist.id);

    await sendPostNotification({ data: { postId: post.id } });

    assert.strictEqual(mailQueueStub.callCount, 2);
  });

  // ── Local mention notifications ────────────────────────────────────────────

  it("creates MENTION_IN_POST notification for a mentioned local artist", async () => {
    const { user: artistUser } = await createUser({
      email: "poster@test.com",
      emailConfirmationToken: null,
    });
    const { user: mentionedUser } = await createUser({
      email: "mentioned@test.com",
      emailConfirmationToken: null,
    });

    const postingArtist = await prisma.profile.create({
      data: {
        name: "Posting Artist",
        urlSlug: "posting-artist",
        userId: artistUser.id,
        enabled: true,
      },
    });

    await prisma.profile.create({
      data: {
        name: "Mentioned Artist",
        urlSlug: "mentioned-artist",
        userId: mentionedUser.id,
        enabled: true,
      },
    });

    const post = await createPublishedPost(postingArtist.id, {
      content: `Hello <a href="/v1/artists/mentioned-artist" data-mention-actor="http://localhost/v1/ap/artists/mentioned-artist">@mentioned-artist</a>`,
    });

    await sendPostNotification({ data: { postId: post.id } });

    const mention = await prisma.notification.findFirst({
      where: {
        postId: post.id,
        userId: mentionedUser.id,
        notificationType: "MENTION_IN_POST",
      },
    });
    assert.ok(mention, "MENTION_IN_POST notification should be created");
    assert.strictEqual(mention?.deliveryMethod, "IN_APP");
  });
});
