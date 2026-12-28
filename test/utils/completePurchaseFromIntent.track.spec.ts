import * as dotenv from "dotenv";
dotenv.config();

import assert from "assert";

import { describe, it } from "mocha";
import sinon from "sinon";
import Stripe from "stripe";

import { sendMailQueue } from "../../src/queues/send-mail-queue";
import { completePurchaseFromIntent } from "../../src/utils/stripe";
import {
  clearTables,
  createCheckout,
  createProfile,
  createTrack,
  createTrackGroup,
  createUser,
} from "../utils";

import prisma from "@mirlo/prisma";

// Covers the webhook-side routing added when track purchases moved onto the
// unified POST /v1/purchase flow: a succeeded PaymentIntent tagged
// purchaseType "track" should record a UserTrackPurchase, the same way
// purchaseType "trackGroup" already records a UserTrackGroupPurchase.
describe("completePurchaseFromIntent - track routing", () => {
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

  it("records a UserTrackPurchase for a succeeded PaymentIntent tagged purchaseType 'track'", async () => {
    sinon.stub(sendMailQueue, "add").resolves();

    const { user: artistUser } = await createUser({
      email: "artist@test.com",
    });
    const { user: buyer } = await createUser({ email: "buyer@test.com" });
    const profile = await createProfile(artistUser.id);
    const tg = await createTrackGroup(profile.id, { minPrice: 0 });
    const track = await createTrack(tg.id, { minPrice: 500 });
    const checkout = await createCheckout(
      profile.id,
      [{ type: "track", id: String(track.id), quantity: 1, amount: 500 }],
      {
        stripeId: "pi_track_webhook_test",
        stripeAccountId: "acct_track_webhook",
      }
    );

    const intent = {
      id: "pi_track_webhook_test",
      amount_received: 500,
      currency: "usd",
      metadata: {
        purchaseType: "track",
        checkoutId: checkout.id,
        artistId: String(profile.id),
        userId: String(buyer.id),
        userEmail: buyer.email,
      },
    } as unknown as Stripe.PaymentIntent;

    await completePurchaseFromIntent(intent, "acct_track_webhook");

    const purchase = await prisma.userTrackPurchase.findFirst({
      where: { userId: buyer.id, trackId: track.id },
      include: { transaction: true },
    });
    assert.ok(purchase, "a UserTrackPurchase should have been created");
    assert.equal(purchase?.transaction?.amount, 500);
  });

  it("takes the track's message from its checkout", async () => {
    sinon.stub(sendMailQueue, "add").resolves();

    const { user: artistUser } = await createUser({
      email: "artist@test.com",
    });
    const { user: buyer } = await createUser({ email: "buyer@test.com" });
    const profile = await createProfile(artistUser.id);
    const tg = await createTrackGroup(profile.id, { minPrice: 0 });
    const track = await createTrack(tg.id, { minPrice: 500 });
    const message = "x".repeat(600);
    const checkout = await createCheckout(
      profile.id,
      [
        {
          type: "track",
          id: String(track.id),
          quantity: 1,
          amount: 500,
          message,
        },
      ],
      {
        stripeId: "pi_track_checkout_message",
        stripeAccountId: "acct_track_webhook",
      }
    );

    const intent = {
      id: "pi_track_checkout_message",
      amount_received: 500,
      currency: "usd",
      metadata: {
        purchaseType: "track",
        artistId: String(profile.id),
        userId: String(buyer.id),
        userEmail: buyer.email,
        checkoutId: checkout.id,
      },
    } as unknown as Stripe.PaymentIntent;

    await completePurchaseFromIntent(intent, "acct_track_webhook");

    const purchase = await prisma.userTrackPurchase.findFirst({
      where: { userId: buyer.id, trackId: track.id },
    });
    assert.equal(purchase?.message, message);
  });

  it("ignores an intent from another account that names a real checkout", async () => {
    const { user: artistUser } = await createUser({
      email: "artist@test.com",
    });
    const { user: buyer } = await createUser({ email: "buyer@test.com" });
    const profile = await createProfile(artistUser.id);
    const tg = await createTrackGroup(profile.id, { minPrice: 0 });
    const track = await createTrack(tg.id, { minPrice: 50000 });
    const checkout = await createCheckout(
      profile.id,
      [{ type: "track", id: String(track.id), quantity: 1, amount: 50000 }],
      { stripeId: "pi_artist_unpaid", stripeAccountId: "acct_artist" }
    );

    const forged = {
      id: "pi_buyer_own_account",
      amount_received: 50,
      currency: "usd",
      metadata: {
        purchaseType: "track",
        checkoutId: checkout.id,
        artistId: String(profile.id),
        userId: String(buyer.id),
        userEmail: buyer.email,
      },
    } as unknown as Stripe.PaymentIntent;

    await completePurchaseFromIntent(forged, "acct_buyer");
    await completePurchaseFromIntent(
      { ...forged, id: "pi_artist_unpaid" } as Stripe.PaymentIntent,
      "acct_buyer"
    );

    const count = await prisma.userTrackPurchase.count({
      where: { userId: buyer.id },
    });
    assert.equal(count, 0);
    const after = await prisma.checkout.findUnique({
      where: { id: checkout.id },
    });
    assert.equal(after?.completedAt, null);
  });

  it("ignores items carried in an intent's metadata", async () => {
    const { user: artistUser } = await createUser({
      email: "artist@test.com",
    });
    const { user: buyer } = await createUser({ email: "buyer@test.com" });
    const profile = await createProfile(artistUser.id);
    const tg = await createTrackGroup(profile.id, { minPrice: 0 });
    const track = await createTrack(tg.id, { minPrice: 500 });

    const intent = {
      id: "pi_track_legacy_metadata",
      amount_received: 50,
      currency: "usd",
      metadata: {
        purchaseType: "track",
        items: JSON.stringify([
          { type: "track", id: String(track.id), quantity: 1, amount: 50 },
        ]),
        artistId: String(profile.id),
        userId: String(buyer.id),
        userEmail: buyer.email,
      },
    } as unknown as Stripe.PaymentIntent;

    await completePurchaseFromIntent(intent, "acct_buyer");

    const count = await prisma.userTrackPurchase.count({
      where: { userId: buyer.id },
    });
    assert.equal(count, 0);
  });

  it("ignores a 'track' intent that names no checkout", async () => {
    const { user: artistUser } = await createUser({
      email: "artist@test.com",
    });
    const { user: buyer } = await createUser({ email: "buyer@test.com" });
    const profile = await createProfile(artistUser.id);

    const intent = {
      id: "pi_track_missing_id",
      amount_received: 500,
      currency: "usd",
      metadata: {
        purchaseType: "track",
        artistId: String(profile.id),
        userId: String(buyer.id),
        userEmail: buyer.email,
      },
    } as unknown as Stripe.PaymentIntent;

    await completePurchaseFromIntent(intent, "acct_track_webhook_2");

    const count = await prisma.userTrackPurchase.count({
      where: { userId: buyer.id },
    });
    assert.equal(count, 0);
  });
});
