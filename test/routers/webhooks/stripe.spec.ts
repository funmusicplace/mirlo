import assert from "node:assert";

import * as dotenv from "dotenv";
import { Request, Response } from "express";

dotenv.config();
import { describe, it } from "mocha";
import sinon from "sinon";
import Stripe from "stripe";

import * as sendMailQueueModule from "../../../src/queues/send-mail-queue";
import stripeConnectWebhook from "../../../src/routers/v1/webhooks/stripe/connect";
import * as handleFinishedTransactions from "../../../src/utils/handleFinishedTransactions";
import * as stripeUtils from "../../../src/utils/stripe";
import { handleInvoicePaid } from "../../../src/utils/stripe";
import * as subscriptionModule from "../../../src/utils/subscription";
import {
  clearTables,
  createFundraiser,
  createFundraiserPledge,
  createProfile,
  createTier,
  createTrackGroup,
  createUser,
} from "../../utils";

import prisma from "@mirlo/prisma";

describe("Stripe Webhooks - Failed Payments", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  afterEach(async () => {
    sinon.restore();
    await sendMailQueueModule.sendMailQueue.close();
    await sendMailQueueModule.sendMailQueueEvents.close();
  });

  describe("invoice.payment_failed webhook", () => {
    it("should handle failed invoice payment for subscription", async () => {
      const { user } = await createUser({
        email: "subscriber@test.com",
      });
      const profile = await createProfile(user.id);

      // Create a subscription tier
      const tier = await createTier(profile.id, {
        name: "Premium",
        minAmount: 1000,
      });

      // Create a subscription
      await prisma.profileUserSubscription.create({
        data: {
          userId: user.id,
          profileSubscriptionTierId: tier.id,
          stripeSubscriptionKey: "sub_1234567890",
          amount: 1000,
        },
      });

      // Mock manageSubscriptionReceipt
      const manageSubscriptionReceiptStub = sinon.stub(
        subscriptionModule,
        "manageSubscriptionReceipt"
      );

      // Create webhook event
      const failedInvoice = {
        id: "in_1234567890",
        object: "invoice",
        subscription: "sub_1234567890",
        payment_intent: "pi_1234567890",
        amount_paid: 1000,
        currency: "usd",
        application_fee_amount: 100,
        metadata: {},
        status: "open",
      } as unknown as Stripe.Invoice;

      // Mock stripe.paymentIntents.retrieve
      const paymentIntentStub = sinon
        .stub(stripeUtils.stripe.paymentIntents, "retrieve")
        .resolves({
          client_secret: "pi_1234567890_secret_test",
          status: "requires_payment_method",
        } as unknown as Stripe.Response<Stripe.PaymentIntent>);

      // Call the handler
      await stripeUtils.handleInvoicePaymentFailed(
        failedInvoice,
        "acct_test_account"
      );

      // Assert manageSubscriptionReceipt was called
      assert.equal(manageSubscriptionReceiptStub.calledOnce, true);
      const callArgs = manageSubscriptionReceiptStub.getCall(0).args[0];
      assert.equal(callArgs.status, "FAILED");
      assert.equal(callArgs.processorSubscriptionReferenceId, "sub_1234567890");
      assert.ok(callArgs.urlParams?.includes("clientSecret")); // urlParams
    });

    it("should ignore a failed invoice that isn't for a subscription", async () => {
      const manageSubscriptionReceiptStub = sinon.stub(
        subscriptionModule,
        "manageSubscriptionReceipt"
      );

      const failedInvoice = {
        id: "in_no_subscription",
        object: "invoice",
        subscription: null,
        payment_intent: "pi_no_subscription",
        metadata: {},
        status: "open",
      } as unknown as Stripe.Invoice;

      await stripeUtils.handleInvoicePaymentFailed(
        failedInvoice,
        "acct_test_account"
      );

      assert.equal(manageSubscriptionReceiptStub.called, false);
    });
  });

  describe("payment_intent.payment_failed webhook", () => {
    it("should handle failed payment intent for fundraiser pledge", async () => {
      const { user } = await createUser({
        email: "pledger@test.com",
      });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id);

      // Create a fundraiser
      const fundraiser = await createFundraiser(trackGroup.profileId, {
        trackGroupId: trackGroup.id,
        name: "Help Us Record",
      });

      // Create a transaction
      const transaction = await prisma.userTransaction.create({
        data: {
          userId: user.id,
          amount: 5000,
          currency: "usd",
          paymentStatus: "PENDING",
        },
      });

      // Create a fundraiser pledge
      await createFundraiserPledge(fundraiser.id, user.id, {
        amount: 5000,
        associatedTransactionId: transaction.id,
        stripeSetupIntentId: "seti_test_123",
      });

      // Mock handleFundraiserPledgePaymentFailure
      const handleFundraiserPledgePaymentFailureStub = sinon.stub(
        handleFinishedTransactions,
        "handleFundraiserPledgePaymentFailure"
      );

      const failedIntent = {
        id: "pi_fundraiser_failed",
        object: "payment_intent",
        metadata: {
          purchaseType: "fundraiserPledge",
          transactionId: transaction.id,
        },
        status: "requires_payment_method",
        client_secret: "pi_fundraiser_failed_secret_test",
      } as unknown as Stripe.PaymentIntent;

      await stripeUtils.handlePaymentIntentFailed(
        failedIntent,
        "acct_test_account"
      );

      // Assert handleFundraiserPledgePaymentFailure was called
      assert.equal(handleFundraiserPledgePaymentFailureStub.calledOnce, true);
      const callArgs = handleFundraiserPledgePaymentFailureStub.getCall(0).args;
      assert.equal(callArgs[0], String(transaction.id)); // transactionId
      assert.ok(callArgs[1].includes("clientSecret")); // urlParams
      assert.ok(callArgs[1].includes("acct_test_account")); // stripeAccountId
    });

    it("should not handle failed payment intent for non-fundraiser types", async () => {
      const { user } = await createUser({
        email: "buyer@test.com",
      });

      const handleFundraiserPledgePaymentFailureStub = sinon.stub(
        handleFinishedTransactions,
        "handleFundraiserPledgePaymentFailure"
      );

      const failedIntent = {
        id: "pi_non_fundraiser",
        object: "payment_intent",
        metadata: {
          purchaseType: "trackGroup", // Not a fundraiser pledge
          transactionId: "12345",
        },
        status: "requires_payment_method",
        client_secret: "pi_non_fundraiser_secret",
      } as unknown as Stripe.PaymentIntent;

      await stripeUtils.handlePaymentIntentFailed(
        failedIntent,
        "acct_test_account"
      );

      // Assert handleFundraiserPledgePaymentFailure was NOT called
      assert.equal(handleFundraiserPledgePaymentFailureStub.calledOnce, false);
    });

    it("should handle payment intent with missing metadata", async () => {
      const handleFundraiserPledgePaymentFailureStub = sinon.stub(
        handleFinishedTransactions,
        "handleFundraiserPledgePaymentFailure"
      );

      const failedIntent = {
        id: "pi_no_metadata",
        object: "payment_intent",
        metadata: undefined,
        status: "requires_payment_method",
        client_secret: "pi_no_metadata_secret",
      } as unknown as Stripe.PaymentIntent;

      // Should not throw
      await stripeUtils.handlePaymentIntentFailed(
        failedIntent,
        "acct_test_account"
      );

      assert.equal(handleFundraiserPledgePaymentFailureStub.calledOnce, false);
    });
  });

  describe("invoice.paid webhook for subscription", () => {
    it("should grant user access to subscription tier releases when invoice is paid", async () => {
      const { user: profileOwner } = await createUser({
        email: "artist@artist.com",
      });

      const { user: subscriber } = await createUser({
        email: "subscriber@subscriber.com",
        emailConfirmationToken: null,
      });

      const profile = await createProfile(profileOwner.id);

      // Create subscription tier with releases using utility function
      const tier = await createTier(profile.id, {
        name: "Premium Tier",
      });

      // Create multiple releases for the artist using utility function
      const release1 = await createTrackGroup(profile.id, {
        title: "Album 1",
        urlSlug: "album-1",
      });

      const release2 = await createTrackGroup(profile.id, {
        title: "Album 2",
        urlSlug: "album-2",
      });

      // Add releases to the subscription tier
      await prisma.subscriptionTierRelease.createMany({
        data: [
          {
            tierId: tier.id,
            trackGroupId: release1.id,
          },
          {
            tierId: tier.id,
            trackGroupId: release2.id,
          },
        ],
      });

      // Create a subscription for the user
      const subscriptionKey = "sub_test123";
      const subscription = await prisma.profileUserSubscription.create({
        data: {
          stripeSubscriptionKey: subscriptionKey,
          deletedAt: null,
          userId: subscriber.id,
          profileSubscriptionTierId: tier.id,
          amount: 10,
        },
      });

      // Mock stripe subscriptions.retrieve to get nextBillingDate
      sinon.stub(stripeUtils.stripe.subscriptions, "retrieve").resolves({
        current_period_end: Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60, // 30 days from now
      } as any);

      // Mock stripe paymentIntents.retrieve to avoid actual API calls
      const paymentIntentsStub = sinon
        .stub(stripeUtils.stripe.paymentIntents, "retrieve")
        .resolves({
          id: "pi_test_123",
          client_secret: "secret_123",
          latest_charge: {
            balance_transaction: {
              fee_details: [{ type: "stripe_fee", amount: 30 }],
            },
          },
        } as any);

      // Mock sendMailQueue to verify emails are queued (not sent synchronously)
      const sendMailStub = sinon
        .stub(sendMailQueueModule.sendMailQueue, "add")
        .resolves({} as any);

      // Simulate the Stripe invoice.paid webhook with proper typing
      const mockInvoice = {
        id: "in_test_invoice_123",
        subscription: subscriptionKey,
        amount_paid: 1000,
        currency: "usd",
        application_fee_amount: 200,
        payment_intent: "pi_test_123",
        billing_reason: "subscription_create",
      } as any;

      // Handle the invoice paid event
      await handleInvoicePaid(mockInvoice, "acct_test_account");

      // Verify a subscription charge transaction was created
      const transaction = await prisma.userTransaction.findFirst({
        where: {
          stripeId: "in_test_invoice_123",
        },
        include: {
          profileUserSubscriptionCharges: true,
        },
      });

      assert.ok(transaction, "Transaction should be created");
      assert.equal(transaction.amount, 1000, "Amount should be 1000");
      assert.equal(transaction.userId, subscriber.id, "User ID should match");
      assert.equal(
        transaction.platformCut,
        200,
        "platformCut should come from the invoice's own application_fee_amount"
      );
      assert.equal(
        transaction.stripeCut,
        30,
        "stripeCut should be resolved via getFeeDetailsFromInvoice -> getFeesFromPaymentIntent from the already-expanded balance_transaction.fee_details"
      );
      assert.equal(
        transaction.profileUserSubscriptionCharges.length,
        1,
        "Should have one subscription charge"
      );
      assert.equal(
        transaction.profileUserSubscriptionCharges[0].profileUserSubscriptionId,
        subscription.id,
        "Charge should be linked to correct subscription"
      );

      // Verify user got access to both releases
      const userPurchases = await prisma.userTrackGroupPurchase.findMany({
        where: {
          userId: subscriber.id,
        },
      });

      assert.equal(
        userPurchases.length,
        2,
        "User should have access to 2 releases"
      );
      assert.ok(
        userPurchases.some((p) => p.trackGroupId === release1.id),
        "User should have access to first release"
      );
      assert.ok(
        userPurchases.some((p) => p.trackGroupId === release2.id),
        "User should have access to second release"
      );
      assert.ok(
        userPurchases.every((p) => p.userTransactionId === transaction.id),
        "All purchases should link back to the transaction"
      );

      // Verify nextBillingDate was stored on subscription
      const updatedSubscription =
        await prisma.profileUserSubscription.findFirst({
          where: { id: subscription.id },
        });
      assert.ok(
        updatedSubscription?.nextBillingDate,
        "Next billing date should be set"
      );

      // Verify emails were queued (not sent synchronously)
      assert.equal(
        sendMailStub.calledTwice,
        true,
        "Should queue two emails: receipt + artist notification"
      );

      const receiptCall = sendMailStub.getCall(0).args[1];
      assert.equal(
        receiptCall.template,
        "artist-subscription-receipt",
        "First email should be subscription receipt"
      );
      assert.equal(
        receiptCall.message.to,
        subscriber.email,
        "Receipt should go to subscriber"
      );

      const profileNotificationCall = sendMailStub.getCall(1).args[1];
      assert.equal(
        profileNotificationCall.template,
        "artist-new-subscriber-announce",
        "Second email should be artist notification"
      );
      assert.equal(
        profileNotificationCall.message.to,
        profileOwner.email,
        "Artist notification should go to artist"
      );

      paymentIntentsStub.restore();
    });

    it("should handle invoice.paid with no subscription tier releases", async () => {
      const sendMailStub = sinon
        .stub(sendMailQueueModule.sendMailQueue, "add")
        .resolves({} as any);

      const { user: profileOwner } = await createUser({
        email: "artist@artist.com",
      });

      const { user: subscriber } = await createUser({
        email: "subscriber@subscriber.com",
        emailConfirmationToken: null,
      });
      // Mock stripe subscriptions.retrieve to get nextBillingDate
      sinon.stub(stripeUtils.stripe.subscriptions, "retrieve").resolves({
        current_period_end: Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60, // 30 days from now
      } as any);
      const profile = await createProfile(profileOwner.id);

      // Create subscription tier WITHOUT releases using utility function
      const tier = await createTier(profile.id, {
        name: "Basic Tier",
      });

      // Create a subscription for the user
      const subscriptionKey = "sub_test456";
      const subscription = await prisma.profileUserSubscription.create({
        data: {
          stripeSubscriptionKey: subscriptionKey,
          deletedAt: null,
          userId: subscriber.id,
          profileSubscriptionTierId: tier.id,
          amount: 5,
        },
      });

      // Mock stripe paymentIntents.retrieve
      const paymentIntentsStub = sinon
        .stub(stripeUtils.stripe.paymentIntents, "retrieve")
        .resolves({
          id: "pi_test_456",
          client_secret: "secret_456",
          latest_charge: {
            balance_transaction: {
              fee_details: [{ type: "stripe_fee", amount: 15 }],
            },
          },
        } as any);

      // Simulate the Stripe invoice.paid webhook
      const mockInvoice = {
        id: "in_test_invoice_456",
        subscription: subscriptionKey,
        amount_paid: 500,
        currency: "usd",
        application_fee_amount: 100,
        payment_intent: "pi_test_456",
      } as any;

      // Handle the invoice paid event
      await handleInvoicePaid(mockInvoice, "acct_test_account");

      // Verify transaction was created
      const transaction = await prisma.userTransaction.findFirst({
        where: {
          stripeId: "in_test_invoice_456",
        },
      });

      assert.ok(transaction, "Transaction should be created");
      assert.equal(transaction.amount, 500);

      // Verify NO purchases were created (since tier has no releases)
      const userPurchases = await prisma.userTrackGroupPurchase.findMany({
        where: {
          userId: subscriber.id,
        },
      });

      assert.equal(
        userPurchases.length,
        0,
        "User should have no track group purchases (tier has no releases)"
      );

      // Verify emails were still queued (subscription receipt + artist notification)
      assert.equal(
        sendMailStub.calledTwice,
        true,
        "Should queue two emails: receipt + artist notification"
      );

      const receiptCall = sendMailStub.getCall(0).args[1];
      assert.equal(
        receiptCall.template,
        "artist-subscription-receipt",
        "First email should be subscription receipt"
      );

      const profileNotificationCall = sendMailStub.getCall(1).args[1];
      assert.equal(
        profileNotificationCall.template,
        "artist-new-subscriber-announce",
        "Second email should be artist notification"
      );

      paymentIntentsStub.restore();
    });

    const payInvoiceWith = async (paymentMethod: string) => {
      sinon.stub(subscriptionModule, "manageSubscriptionReceipt");
      sinon.stub(stripeUtils.stripe.subscriptions, "retrieve").resolves({
        current_period_end: Math.floor(Date.now() / 1000),
        default_payment_method: "pm_old_card",
      } as any);
      sinon.stub(stripeUtils.stripe.paymentIntents, "retrieve").resolves({
        id: "pi_retry",
        payment_method: paymentMethod,
        latest_charge: {
          balance_transaction: { fee_details: [] },
        },
      } as any);
      const updateStub = sinon
        .stub(stripeUtils.stripe.subscriptions, "update")
        .resolves({} as any);

      await handleInvoicePaid(
        {
          id: "in_retry",
          subscription: "sub_retry",
          amount_paid: 500,
          currency: "usd",
          payment_intent: "pi_retry",
        } as any,
        "acct_test_account"
      );
      return updateStub;
    };

    it("makes the card that paid a failed renewal the subscription's default", async () => {
      const updateStub = await payInvoiceWith("pm_new_card");

      assert.equal(updateStub.calledOnce, true);
      assert.deepEqual(updateStub.getCall(0).args, [
        "sub_retry",
        { default_payment_method: "pm_new_card" },
        { stripeAccount: "acct_test_account" },
      ]);
    });

    it("leaves the subscription alone when paid with its default card", async () => {
      const updateStub = await payInvoiceWith("pm_old_card");

      assert.equal(updateStub.called, false);
    });
  });

  describe("customer.subscription.deleted webhook", () => {
    it("sets deletedAt and preserves the cancellation reason when a cancelled subscription's period ends", async () => {
      const { user: profileOwner } = await createUser({
        email: "artist@artist.com",
      });
      const { user: subscriber } = await createUser({
        email: "subscriber@subscriber.com",
      });
      const profile = await createProfile(profileOwner.id);
      const tier = await createTier(profile.id, { name: "Premium" });

      const subscription = await prisma.profileUserSubscription.create({
        data: {
          stripeSubscriptionKey: "sub_ending_123",
          userId: subscriber.id,
          profileSubscriptionTierId: tier.id,
          amount: 500,
          deleteReason: "USER_CANCELLED",
        },
      });

      await stripeUtils.handleSubscriptionDeleted({
        id: "sub_ending_123",
        object: "subscription",
        cancellation_details: { reason: "cancellation_requested" },
      } as unknown as Stripe.Subscription);

      // Read raw: the Prisma client soft-delete extension filters deletedAt
      // rows out of normal finds, so we'd never see the now-deleted row.
      const [after] = await prisma.$queryRaw<
        { deletedAt: Date | null; deleteReason: string | null }[]
      >`SELECT "deletedAt", "deleteReason" FROM "ProfileUserSubscription" WHERE id = ${subscription.id}`;
      assert.ok(after.deletedAt, "deletedAt should be set at period end");
      assert.equal(
        after.deleteReason,
        "USER_CANCELLED",
        "should preserve the reason recorded at cancellation time"
      );
    });

    it("records PAYMENT_FAILURE when Stripe ends the subscription after exhausting retries", async () => {
      const { user: profileOwner } = await createUser({
        email: "artist@artist.com",
      });
      const { user: subscriber } = await createUser({
        email: "subscriber@subscriber.com",
      });
      const profile = await createProfile(profileOwner.id);
      const tier = await createTier(profile.id, { name: "Premium" });

      const subscription = await prisma.profileUserSubscription.create({
        data: {
          stripeSubscriptionKey: "sub_failed_123",
          userId: subscriber.id,
          profileSubscriptionTierId: tier.id,
          amount: 500,
        },
      });

      await stripeUtils.handleSubscriptionDeleted({
        id: "sub_failed_123",
        object: "subscription",
        cancellation_details: { reason: "payment_failed" },
      } as unknown as Stripe.Subscription);

      const [after] = await prisma.$queryRaw<
        { deletedAt: Date | null; deleteReason: string | null }[]
      >`SELECT "deletedAt", "deleteReason" FROM "ProfileUserSubscription" WHERE id = ${subscription.id}`;
      assert.ok(after.deletedAt);
      assert.equal(after.deleteReason, "PAYMENT_FAILURE");
    });

    it("does not touch an already-deleted subscription", async () => {
      const { user: profileOwner } = await createUser({
        email: "artist@artist.com",
      });
      const { user: subscriber } = await createUser({
        email: "subscriber@subscriber.com",
      });
      const profile = await createProfile(profileOwner.id);
      const tier = await createTier(profile.id, { name: "Premium" });

      const alreadyDeletedAt = new Date("2020-01-01T00:00:00.000Z");
      const subscription = await prisma.profileUserSubscription.create({
        data: {
          stripeSubscriptionKey: "sub_already_gone",
          userId: subscriber.id,
          profileSubscriptionTierId: tier.id,
          amount: 500,
          deletedAt: alreadyDeletedAt,
          deleteReason: "USER_CANCELLED",
        },
      });

      await stripeUtils.handleSubscriptionDeleted({
        id: "sub_already_gone",
        object: "subscription",
        cancellation_details: { reason: "payment_failed" },
      } as unknown as Stripe.Subscription);

      // The handler's deletedAt: null guard means an already-deleted row is
      // left untouched — neither its deletedAt nor its reason should change.
      const [after] = await prisma.$queryRaw<
        { deletedAt: Date | null; deleteReason: string | null }[]
      >`SELECT "deletedAt", "deleteReason" FROM "ProfileUserSubscription" WHERE id = ${subscription.id}`;
      assert.equal(
        new Date(after.deletedAt!).toISOString(),
        alreadyDeletedAt.toISOString()
      );
      assert.equal(after.deleteReason, "USER_CANCELLED");
    });

    it("emails the artist when a subscription ends and they opted in", async () => {
      const mailStub = sinon
        .stub(sendMailQueueModule.sendMailQueue, "add")
        .resolves();
      const { user: profileOwner } = await createUser({
        email: "artist@artist.com",
      });
      const { user: subscriber } = await createUser({
        email: "subscriber@subscriber.com",
      });
      const profile = await createProfile(profileOwner.id);
      await prisma.profile.update({
        where: { id: profile.id },
        data: { notifyOnSubscriptionEnd: true },
      });
      const tier = await createTier(profile.id, { name: "Premium" });

      await prisma.profileUserSubscription.create({
        data: {
          stripeSubscriptionKey: "sub_notify_123",
          userId: subscriber.id,
          profileSubscriptionTierId: tier.id,
          amount: 500,
        },
      });

      await stripeUtils.handleSubscriptionDeleted({
        id: "sub_notify_123",
        object: "subscription",
        cancellation_details: { reason: "payment_failed" },
      } as unknown as Stripe.Subscription);

      assert.equal(mailStub.callCount, 1);
      const data = mailStub.firstCall.args[1] as any;
      assert.equal(data.template, "artist-subscription-ended");
      assert.equal(data.message.to, "artist@artist.com");
      assert.equal(data.locals.reason, "PAYMENT_FAILURE");
      assert.equal(data.locals.user.email, "subscriber@subscriber.com");
    });

    it("doesn't email the artist when they haven't opted in, or were already told at cancellation", async () => {
      const mailStub = sinon
        .stub(sendMailQueueModule.sendMailQueue, "add")
        .resolves();
      const { user: profileOwner } = await createUser({
        email: "artist@artist.com",
      });
      const { user: subscriber } = await createUser({
        email: "subscriber@subscriber.com",
      });
      const profile = await createProfile(profileOwner.id);
      const tier = await createTier(profile.id, { name: "Premium" });

      await prisma.profileUserSubscription.create({
        data: {
          stripeSubscriptionKey: "sub_quiet_123",
          userId: subscriber.id,
          profileSubscriptionTierId: tier.id,
          amount: 500,
        },
      });
      await stripeUtils.handleSubscriptionDeleted({
        id: "sub_quiet_123",
        object: "subscription",
        cancellation_details: { reason: "payment_failed" },
      } as unknown as Stripe.Subscription);

      await prisma.profile.update({
        where: { id: profile.id },
        data: { notifyOnSubscriptionEnd: true },
      });
      const otherTier = await createTier(profile.id, { name: "Basic" });
      await prisma.profileUserSubscription.create({
        data: {
          stripeSubscriptionKey: "sub_cancelled_123",
          userId: subscriber.id,
          profileSubscriptionTierId: otherTier.id,
          amount: 500,
          deleteReason: "USER_CANCELLED",
        },
      });
      await stripeUtils.handleSubscriptionDeleted({
        id: "sub_cancelled_123",
        object: "subscription",
        cancellation_details: { reason: "cancellation_requested" },
      } as unknown as Stripe.Subscription);

      assert.equal(mailStub.callCount, 0);
    });

    it("downgrades to the free tier instead of deleting when keepFollowingOnCancel is set", async () => {
      const { user: artistUser } = await createUser({
        email: "artist@artist.com",
      });
      const { user: subscriber } = await createUser({
        email: "subscriber@subscriber.com",
      });
      const artist = await createProfile(artistUser.id);
      const freeTier = await createTier(artist.id, {
        name: "Follow",
        isDefaultTier: true,
      });
      const paidTier = await createTier(artist.id, { name: "Premium" });

      const subscription = await prisma.profileUserSubscription.create({
        data: {
          stripeSubscriptionKey: "sub_keep_following_123",
          userId: subscriber.id,
          profileSubscriptionTierId: paidTier.id,
          amount: 500,
          deleteReason: "USER_CANCELLED",
          keepFollowingOnCancel: true,
        },
      });

      await stripeUtils.handleSubscriptionDeleted({
        id: "sub_keep_following_123",
        object: "subscription",
        cancellation_details: { reason: "cancellation_requested" },
      } as unknown as Stripe.Subscription);

      const after = await prisma.profileUserSubscription.findFirst({
        where: { id: subscription.id },
      });
      assert.ok(after, "subscription should still be active, not deleted");
      assert.equal(after?.profileSubscriptionTierId, freeTier.id);
      assert.equal(after?.stripeSubscriptionKey, null);
      assert.equal(after?.keepFollowingOnCancel, false);
    });

    it("still deletes on payment failure even when keepFollowingOnCancel is set", async () => {
      const { user: artistUser } = await createUser({
        email: "artist@artist.com",
      });
      const { user: subscriber } = await createUser({
        email: "subscriber@subscriber.com",
      });
      const artist = await createProfile(artistUser.id);
      await createTier(artist.id, { name: "Follow", isDefaultTier: true });
      const paidTier = await createTier(artist.id, { name: "Premium" });

      const subscription = await prisma.profileUserSubscription.create({
        data: {
          stripeSubscriptionKey: "sub_keep_following_but_failed",
          userId: subscriber.id,
          profileSubscriptionTierId: paidTier.id,
          amount: 500,
          keepFollowingOnCancel: true,
        },
      });

      await stripeUtils.handleSubscriptionDeleted({
        id: "sub_keep_following_but_failed",
        object: "subscription",
        cancellation_details: { reason: "payment_failed" },
      } as unknown as Stripe.Subscription);

      const [after] = await prisma.$queryRaw<
        { deletedAt: Date | null; deleteReason: string | null }[]
      >`SELECT "deletedAt", "deleteReason" FROM "ProfileUserSubscription" WHERE id = ${subscription.id}`;
      assert.ok(after.deletedAt);
      assert.equal(after.deleteReason, "PAYMENT_FAILURE");
    });

    it("handles an unknown subscription key without throwing", async () => {
      // No matching row exists; the handler should simply no-op
      await stripeUtils.handleSubscriptionDeleted({
        id: "sub_does_not_exist",
        object: "subscription",
        cancellation_details: { reason: "cancellation_requested" },
      } as unknown as Stripe.Subscription);
    });
  });

  describe("webhook endpoint integration", () => {
    it("should process invoice.payment_failed event from webhook", async () => {
      const { user } = await createUser({
        email: "webhook@test.com",
      });
      const profile = await createProfile(user.id);
      const tier = await createTier(profile.id, {
        name: "Basic",
        minAmount: 500,
      });

      // Mock verifyStripeSignature
      const verifySignatureStub = sinon
        .stub(stripeUtils, "verifyStripeSignature")
        .resolves({
          type: "invoice.payment_failed",
          account: "acct_1234",
          livemode: false,
          data: {
            object: {
              id: "in_webhook_test",
              subscription: "sub_webhook",
              payment_intent: "pi_webhook",
              metadata: {
                userId: String(user.id),
                tierId: String(tier.id),
                purchaseType: "subscription",
              },
              status: "open",
            },
          },
        } as unknown as Stripe.Event);

      // Mock handleInvoicePaymentFailed
      const handleInvoicePaymentFailedStub = sinon.stub(
        stripeUtils,
        "handleInvoicePaymentFailed"
      );

      // Mock the response object
      const mockResponse = {
        send: sinon.stub(),
        status: sinon.stub().returnsThis(),
        json: sinon.stub(),
      };

      const req = {} as unknown as Request;
      const res = mockResponse as unknown as Response;
      const next = () => {};

      // Get the webhook handler
      const handler = stripeConnectWebhook();

      // Call POST handler
      await handler.POST(req, res, next);

      // Assert verifyStripeSignature was called
      assert.equal(verifySignatureStub.calledOnce, true);

      // Assert handleInvoicePaymentFailed was called
      assert.equal(handleInvoicePaymentFailedStub.calledOnce, true);

      // Assert response was sent
      assert.equal(mockResponse.send.calledOnce, true);
    });

    it("should process customer.subscription.deleted event from webhook", async () => {
      const verifySignatureStub = sinon
        .stub(stripeUtils, "verifyStripeSignature")
        .resolves({
          type: "customer.subscription.deleted",
          account: "acct_1234",
          livemode: false,
          data: {
            object: {
              id: "sub_webhook_del",
              object: "subscription",
              cancellation_details: { reason: "cancellation_requested" },
            },
          },
        } as unknown as Stripe.Event);

      const handleSubscriptionDeletedStub = sinon.stub(
        stripeUtils,
        "handleSubscriptionDeleted"
      );

      const mockResponse = {
        send: sinon.stub(),
        status: sinon.stub().returnsThis(),
        json: sinon.stub(),
      };

      const req = {} as unknown as Request;
      const res = mockResponse as unknown as Response;
      const next = () => {};

      const handler = stripeConnectWebhook();

      await handler.POST(req, res, next);

      assert.equal(verifySignatureStub.calledOnce, true);
      assert.equal(handleSubscriptionDeletedStub.calledOnce, true);
      assert.equal(mockResponse.send.calledOnce, true);
    });

    it("should process payment_intent.payment_failed event from webhook", async () => {
      const verifySignatureStub = sinon
        .stub(stripeUtils, "verifyStripeSignature")
        .resolves({
          type: "payment_intent.payment_failed",
          account: "acct_1234",
          livemode: false,
          data: {
            object: {
              id: "pi_webhook_test",
              metadata: {
                purchaseType: "fundraiserPledge",
                transactionId: "123",
              },
              status: "requires_payment_method",
              client_secret: "pi_webhook_secret",
            },
          },
        } as unknown as Stripe.Event);

      // Mock handlePaymentIntentFailed
      const handlePaymentIntentFailedStub = sinon.stub(
        stripeUtils,
        "handlePaymentIntentFailed"
      );

      // Mock the response object
      const mockResponse = {
        send: sinon.stub(),
        status: sinon.stub().returnsThis(),
        json: sinon.stub(),
      };

      const req = {} as unknown as Request;
      const res = mockResponse as unknown as Response;
      const next = () => {};

      // Get the webhook handler
      const handler = stripeConnectWebhook();

      // Call POST handler
      await handler.POST(req, res, next);

      // Assert verifyStripeSignature was called
      assert.equal(verifySignatureStub.calledOnce, true);

      // Assert handlePaymentIntentFailed was called
      assert.equal(handlePaymentIntentFailedStub.calledOnce, true);

      // Assert response was sent
      assert.equal(mockResponse.send.calledOnce, true);
    });

    it("acknowledges but ignores events from the other mode than the platform key", async () => {
      sinon.stub(stripeUtils, "verifyStripeSignature").resolves({
        id: "evt_other_mode",
        type: "payment_intent.succeeded",
        account: "acct_attacker",
        livemode: true,
        data: {
          object: {
            id: "pi_other_mode",
            status: "succeeded",
            metadata: { purchaseType: "trackGroup", checkoutId: "abc" },
          },
        },
      } as unknown as Stripe.Event);
      const handlePaymentIntentSucceededStub = sinon.stub(
        stripeUtils,
        "handlePaymentIntentSucceeded"
      );
      const res = { send: sinon.stub() } as unknown as Response;

      await stripeConnectWebhook().POST({} as Request, res, () => {});

      assert.equal(handlePaymentIntentSucceededStub.called, false);
      assert.equal((res.send as sinon.SinonStub).calledOnce, true);
    });
  });

  describe("handleFundraiserPledgePaymentFailure", () => {
    it("should update transaction status and send failure email", async () => {
      const { user } = await createUser({
        email: "pledger@test.com",
      });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id);

      const fundraiser = await createFundraiser(trackGroup.profileId, {
        trackGroupId: trackGroup.id,
        name: "Help Record",
      });

      const transaction = await prisma.userTransaction.create({
        data: {
          userId: user.id,
          amount: 5000,
          currency: "usd",
          paymentStatus: "PENDING",
        },
      });

      const pledge = await createFundraiserPledge(fundraiser.id, user.id, {
        amount: 5000,
        associatedTransactionId: transaction.id,
        stripeSetupIntentId: "seti_test_123",
      });

      // Mock sendMailQueue.add
      const sendMailStub = sinon
        .stub(sendMailQueueModule.sendMailQueue, "add")
        .resolves({} as any);

      await handleFinishedTransactions.handleFundraiserPledgePaymentFailure(
        transaction.id,
        "clientSecret=test_secret&stripeAccountId=acct_test"
      );

      // Verify transaction status was updated to FAILED
      const updatedTransaction = await prisma.userTransaction.findFirst({
        where: { id: transaction.id },
      });
      assert.equal(updatedTransaction?.paymentStatus, "FAILED");

      // Verify sendMailQueue.add was called
      assert.equal(sendMailStub.calledOnce, true);
      const mailCall = sendMailStub.getCall(0);
      assert.equal(mailCall.args[1].template, "charge-failure");
      assert.equal(mailCall.args[1].message.to, user.email);
      assert.ok(mailCall.args[1].locals.urlParams.includes("clientSecret"));
    });

    it("should handle missing transaction gracefully", async () => {
      const sendMailStub = sinon
        .stub(sendMailQueueModule.sendMailQueue, "add")
        .resolves({} as any);

      // Should not throw when transaction doesn't exist
      await handleFinishedTransactions.handleFundraiserPledgePaymentFailure(
        "nonexistent_transaction_id",
        "clientSecret=test&stripeAccountId=acct_test"
      );

      // Email should not be sent
      assert.equal(sendMailStub.calledOnce, false);
    });

    it("should handle transaction with no associated pledge gracefully", async () => {
      const { user } = await createUser({
        email: "user@test.com",
      });

      const transaction = await prisma.userTransaction.create({
        data: {
          userId: user.id,
          amount: 1000,
          currency: "usd",
          paymentStatus: "PENDING",
        },
      });

      const sendMailStub = sinon
        .stub(sendMailQueueModule.sendMailQueue, "add")
        .resolves({} as any);

      // Should not throw when pledge is missing
      await handleFinishedTransactions.handleFundraiserPledgePaymentFailure(
        transaction.id,
        "clientSecret=test&stripeAccountId=acct_test"
      );

      // Email should not be sent
      assert.equal(sendMailStub.calledOnce, false);
    });
  });

  describe("handleFundraiserPledgePaymentSuccess", () => {
    it("should update transaction and pledge status and create notifications", async () => {
      const { user } = await createUser({
        email: "pledger@test.com",
      });
      const profile = await createProfile(user.id);
      const trackGroup = await createTrackGroup(profile.id);

      const fundraiser = await createFundraiser(trackGroup.profileId, {
        trackGroupId: trackGroup.id,
        name: "Help Record",
      });

      const transaction = await prisma.userTransaction.create({
        data: {
          userId: user.id,
          amount: 5000,
          currency: "usd",
          paymentStatus: "PENDING",
        },
      });

      const pledge = await createFundraiserPledge(fundraiser.id, user.id, {
        amount: 5000,
        stripeSetupIntentId: "seti_test_123",
        associatedTransactionId: transaction.id,
      });

      // Mock sendMailQueue.add
      const sendMailStub = sinon
        .stub(sendMailQueueModule.sendMailQueue, "add")
        .resolves({} as any);

      await handleFinishedTransactions.handleFundraiserPledgePaymentSuccess(
        transaction.id
      );

      // Verify transaction status was updated to COMPLETED
      const updatedTransaction = await prisma.userTransaction.findFirst({
        where: { id: transaction.id },
      });
      assert.equal(updatedTransaction?.paymentStatus, "COMPLETED");

      // Verify pledge was updated with paidAt date
      const updatedPledge = await prisma.fundraiserPledge.findFirst({
        where: { id: pledge.id },
      });
      assert.ok(updatedPledge?.paidAt !== null);
      assert.equal(updatedPledge?.associatedTransactionId, transaction.id);

      // Verify notification was created
      const notification = await prisma.notification.findFirst({
        where: { userId: user.id },
      });
      assert.ok(notification);
      assert.equal(notification?.notificationType, "FUNDRAISER_PLEDGE_CHARGED");

      // Verify user track group purchase was created
      const purchase = await prisma.userTrackGroupPurchase.findFirst({
        where: {
          userId: user.id,
          trackGroupId: trackGroup.id,
        },
      });
      assert.ok(purchase);

      // Verify sendMailQueue.add was called
      assert.equal(sendMailStub.calledOnce, true);
      const mailCall = sendMailStub.getCall(0);
      assert.equal(mailCall.args[1].template, "fundraiser-success");
      assert.equal(mailCall.args[1].message.to, user.email);
      assert.ok(
        mailCall.args[1].locals.fundraiserUrl.endsWith(
          `/${profile.urlSlug}/fundraiser/${fundraiser.id}`
        )
      );
    });

    it("should number the charged pledge as a sale of the payee", async () => {
      const { user: label } = await createUser({ email: "label@test.com" });
      const { user: artistOwner } = await createUser({
        email: "artist@test.com",
      });
      const { user: backer } = await createUser({ email: "backer@test.com" });
      await prisma.user.update({
        where: { id: label.id },
        data: { saleCount: 4 },
      });
      const profile = await createProfile(artistOwner.id, {
        paymentToUserId: label.id,
      });
      const trackGroup = await createTrackGroup(profile.id);
      const fundraiser = await createFundraiser(profile.id, {
        trackGroupId: trackGroup.id,
      });
      const transaction = await prisma.userTransaction.create({
        data: {
          userId: backer.id,
          amount: 5000,
          currency: "usd",
          paymentStatus: "PENDING",
        },
      });
      await createFundraiserPledge(fundraiser.id, backer.id, {
        amount: 5000,
        associatedTransactionId: transaction.id,
      });
      sinon.stub(sendMailQueueModule.sendMailQueue, "add").resolves({} as any);

      await handleFinishedTransactions.handleFundraiserPledgePaymentSuccess(
        transaction.id
      );

      const numbered = await prisma.userTransaction.findFirstOrThrow({
        where: { id: transaction.id },
      });
      assert.equal(numbered.userFriendlyId, "0005");
    });

    it("should handle missing transaction gracefully", async () => {
      const sendMailStub = sinon
        .stub(sendMailQueueModule.sendMailQueue, "add")
        .resolves({} as any);

      // Should not throw when transaction doesn't exist
      await handleFinishedTransactions.handleFundraiserPledgePaymentSuccess(
        "nonexistent_transaction_id"
      );

      // Email should not be sent
      assert.equal(sendMailStub.calledOnce, false);
    });

    it("should handle transaction with no associated pledge gracefully", async () => {
      const { user } = await createUser({
        email: "user@test.com",
      });

      const transaction = await prisma.userTransaction.create({
        data: {
          userId: user.id,
          amount: 1000,
          currency: "usd",
          paymentStatus: "PENDING",
        },
      });

      const sendMailStub = sinon
        .stub(sendMailQueueModule.sendMailQueue, "add")
        .resolves({} as any);

      // Should not throw when pledge is missing
      await handleFinishedTransactions.handleFundraiserPledgePaymentSuccess(
        transaction.id
      );

      // Email should not be sent
      assert.equal(sendMailStub.calledOnce, false);
    });
  });

  describe("chargePledgePayments", () => {
    const setUpPledge = async ({
      withRelease = true,
      artistCurrency,
      pledgeStripeAccountId,
      pledgeCurrency,
      setupIntent = {},
    }: {
      withRelease?: boolean;
      artistCurrency?: string;
      pledgeStripeAccountId?: string;
      pledgeCurrency?: string;
      setupIntent?: Partial<Stripe.SetupIntent>;
    } = {}) => {
      const { user: artistUser } = await createUser({
        email: "artist@test.com",
        stripeAccountId: "acct_pledge",
        currency: artistCurrency,
      });
      const { user: backer } = await createUser({ email: "backer@test.com" });
      const profile = await createProfile(artistUser.id);
      const trackGroup = await createTrackGroup(profile.id);
      const fundraiser = await createFundraiser(profile.id, {
        name: "Help Record",
        goalAmount: 5000,
        trackGroupId: withRelease ? trackGroup.id : undefined,
      });
      const { id: pledgeId } = await createFundraiserPledge(
        fundraiser.id,
        backer.id,
        {
          amount: 5000,
          stripeSetupIntentId: "seti_pledge",
          stripeAccountId: pledgeStripeAccountId,
          currency: pledgeCurrency,
        }
      );
      const pledge = await prisma.fundraiserPledge.findUniqueOrThrow({
        where: { id: pledgeId },
        include: stripeUtils.pledgeChargeInclude,
      });

      sinon.stub(stripeUtils.stripe.accounts, "retrieve").resolves({
        id: "acct_pledge",
        default_currency: "usd",
        country: "US",
      } as unknown as Stripe.Response<Stripe.Account>);
      const setupIntentStub = sinon
        .stub(stripeUtils.stripe.setupIntents, "retrieve")
        .resolves({
          id: "seti_pledge",
          status: "succeeded",
          customer: "cus_backer",
          payment_method: "pm_backer",
          ...setupIntent,
        } as unknown as Stripe.Response<Stripe.SetupIntent>);
      const mailStub = sinon
        .stub(sendMailQueueModule.sendMailQueue, "add")
        .resolves({} as any);
      return { pledge, backer, trackGroup, profile, mailStub, setupIntentStub };
    };

    const chargeAndComplete = async (
      pledge: Awaited<ReturnType<typeof setUpPledge>>["pledge"]
    ) => {
      const createStub = sinon
        .stub(stripeUtils.stripe.paymentIntents, "create")
        .resolves({
          id: "pi_pledge_charge",
          status: "succeeded",
        } as unknown as Stripe.Response<Stripe.PaymentIntent>);
      await stripeUtils.chargePledgePayments(pledge);
      const metadata = (
        createStub.firstCall.args[0] as Stripe.PaymentIntentCreateParams
      ).metadata as Record<string, string>;
      await stripeUtils.handlePaymentIntentSucceeded(
        {
          id: "pi_pledge_charge",
          status: "succeeded",
          metadata,
        } as unknown as Stripe.PaymentIntent,
        "acct_pledge"
      );
    };

    it("completes a pledge on a fundraiser without a release", async () => {
      const { pledge, backer, profile, mailStub } = await setUpPledge({
        withRelease: false,
      });

      await chargeAndComplete(pledge);

      const paidPledge = await prisma.fundraiserPledge.findFirstOrThrow({
        where: { id: pledge.id },
      });
      assert.ok(paidPledge.paidAt, "pledge marked paid");
      const notification = await prisma.notification.findFirstOrThrow({
        where: {
          userId: backer.id,
          notificationType: "FUNDRAISER_PLEDGE_CHARGED",
        },
      });
      assert.equal(notification.trackGroupId, null);
      assert.equal(
        await prisma.userTrackGroupPurchase.count({
          where: { userId: backer.id },
        }),
        0
      );
      const { locals } = mailStub.firstCall.args[1] as {
        locals: Record<string, unknown>;
      };
      assert.equal(locals.fundraiserName, "Help Record");
      assert.equal(locals.trackGroup, undefined);
      assert.deepEqual(locals.artist, {
        id: profile.id,
        name: profile.name,
        urlSlug: profile.urlSlug,
      });
    });

    it("records the charge so payment_intent.succeeded completes the pledge", async () => {
      const { pledge, backer, trackGroup } = await setUpPledge();
      const createStub = sinon
        .stub(stripeUtils.stripe.paymentIntents, "create")
        .resolves({
          id: "pi_pledge_charge",
          status: "succeeded",
        } as unknown as Stripe.Response<Stripe.PaymentIntent>);

      await stripeUtils.chargePledgePayments(pledge);

      const metadata = (
        createStub.firstCall.args[0] as Stripe.PaymentIntentCreateParams
      ).metadata as Record<string, string>;
      const transaction = await prisma.userTransaction.findFirst({
        where: { id: metadata.transactionId },
        include: { associatedPledge: true },
      });
      assert.equal(transaction?.stripeId, "pi_pledge_charge");
      assert.equal(transaction?.paymentStatus, "PENDING");
      assert.equal(transaction?.associatedPledge?.id, pledge.id);

      const intent = {
        id: "pi_pledge_charge",
        status: "succeeded",
        metadata,
      } as unknown as Stripe.PaymentIntent;
      await stripeUtils.handlePaymentIntentSucceeded(intent, "acct_pledge");
      await stripeUtils.handlePaymentIntentSucceeded(intent, "acct_pledge");

      const completed = await prisma.userTransaction.findFirst({
        where: { id: metadata.transactionId },
      });
      assert.equal(completed?.paymentStatus, "COMPLETED");
      const paidPledge = await prisma.fundraiserPledge.findFirst({
        where: { id: pledge.id },
      });
      assert.ok(paidPledge?.paidAt, "pledge marked paid");
      const purchases = await prisma.userTrackGroupPurchase.findMany({
        where: { userId: backer.id, trackGroupId: trackGroup.id },
      });
      assert.equal(purchases.length, 1, "backer gets the album once");
    });

    it("marks the transaction failed when the charge is declined", async () => {
      const { pledge } = await setUpPledge();
      const createStub = sinon
        .stub(stripeUtils.stripe.paymentIntents, "create")
        .rejects(
          new Stripe.errors.StripeCardError({
            type: "card_error",
            code: "authentication_required",
            message: "Your card was declined.",
            payment_intent: {
              id: "pi_pledge_declined",
            } as Stripe.PaymentIntent,
          })
        );

      await stripeUtils.chargePledgePayments(pledge);

      const { transactionId } = (
        createStub.firstCall.args[0] as Stripe.PaymentIntentCreateParams
      ).metadata as Record<string, string>;
      const transaction = await prisma.userTransaction.findFirst({
        where: { id: transactionId },
      });
      assert.equal(transaction?.paymentStatus, "FAILED");
      assert.equal(transaction?.stripeId, "pi_pledge_declined");
    });

    const stubCharge = () =>
      sinon.stub(stripeUtils.stripe.paymentIntents, "create").resolves({
        id: "pi_pledge_charge",
        status: "succeeded",
      } as unknown as Stripe.Response<Stripe.PaymentIntent>);

    it("charges the card the backer saved for this pledge", async () => {
      const { pledge, setupIntentStub } = await setUpPledge({
        setupIntent: { customer: "cus_pledge", payment_method: "pm_pledge" },
      });
      const createStub = stubCharge();

      await stripeUtils.chargePledgePayments(pledge);

      assert.equal(setupIntentStub.firstCall.args[0], "seti_pledge");
      const params = createStub.firstCall.args[0];
      assert.equal(params.customer, "cus_pledge");
      assert.equal(params.payment_method, "pm_pledge");
    });

    it("charges on the account the pledge was saved on, after the payee changed", async () => {
      const { pledge, setupIntentStub } = await setUpPledge({
        pledgeStripeAccountId: "acct_pledge_before",
      });
      const createStub = stubCharge();

      await stripeUtils.chargePledgePayments(pledge);

      assert.deepEqual(setupIntentStub.firstCall.args[1], {
        stripeAccount: "acct_pledge_before",
      });
      assert.deepEqual(createStub.firstCall.args[1], {
        stripeAccount: "acct_pledge_before",
      });
    });

    it("charges in the currency the pledge was quoted in, after the artist's changed", async () => {
      const { pledge } = await setUpPledge({
        artistCurrency: "eur",
        pledgeCurrency: "cad",
      });
      const createStub = stubCharge();

      await stripeUtils.chargePledgePayments(pledge);

      assert.equal(createStub.firstCall.args[0].currency, "cad");
    });

    it("charges an older pledge with no saved currency in the artist's currency", async () => {
      const { pledge } = await setUpPledge({ artistCurrency: "eur" });
      const createStub = stubCharge();

      await stripeUtils.chargePledgePayments(pledge);

      assert.equal(createStub.firstCall.args[0].currency, "eur");
    });

    it("records a failed charge when the pledge has no saved card", async () => {
      const { pledge } = await setUpPledge({
        setupIntent: {
          status: "requires_payment_method",
          payment_method: null,
        },
      });
      const createStub = stubCharge();

      await stripeUtils.chargePledgePayments(pledge);

      assert.equal(createStub.callCount, 0);
      const transaction = await prisma.userTransaction.findFirst({
        where: { associatedPledge: { id: pledge.id } },
      });
      assert.equal(transaction?.paymentStatus, "FAILED");
    });
  });
});
