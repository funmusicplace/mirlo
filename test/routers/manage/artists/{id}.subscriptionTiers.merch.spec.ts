import assert from "node:assert";

import prisma from "@mirlo/prisma";
import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";

import * as sendMailQueueModule from "../../../../src/queues/send-mail-queue";
import {
  clearTables,
  createArtist,
  createMerch,
  createTier,
  createUser,
} from "../../../utils";
import { requestApp } from "../../utils";

describe("manage/artists/{artistId}/subscriptionTiers/{tierId}/merch", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  afterEach(async () => {
    await sendMailQueueModule.sendMailQueue.close();
    await sendMailQueueModule.sendMailQueueEvents.close();
  });

  const setUp = async (collectAddress = true) => {
    const { user, accessToken } = await createUser({ email: "test@test.com" });
    const artist = await createArtist(user.id);
    const tier = await createTier(artist.id, { collectAddress });
    const merch = await createMerch(artist.id);
    return { accessToken, artist, tier, merch };
  };

  const addMerch = (
    { accessToken, artist, tier }: Awaited<ReturnType<typeof setUp>>,
    merchId: string
  ) =>
    requestApp
      .post(`manage/artists/${artist.id}/subscriptionTiers/${tier.id}/merch`)
      .send({ merchId })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

  it("adds merch to a tier and lists it with the tier", async () => {
    const ctx = await setUp();

    const response = await addMerch(ctx, ctx.merch.id);
    assert.equal(response.statusCode, 200);

    const tiers = await requestApp
      .get(`manage/artists/${ctx.artist.id}/subscriptionTiers`)
      .set("Cookie", [`jwt=${ctx.accessToken}`])
      .set("Accept", "application/json");
    assert.deepEqual(
      tiers.body.results[0].merch.map((m: { merchId: string }) => m.merchId),
      [ctx.merch.id]
    );
  });

  it("refuses merch when the tier doesn't collect addresses", async () => {
    const ctx = await setUp(false);

    const response = await addMerch(ctx, ctx.merch.id);
    assert.equal(response.statusCode, 400);
  });

  it("refuses merch that has options", async () => {
    const ctx = await setUp();
    await prisma.merchOptionType.create({
      data: { merchId: ctx.merch.id, optionName: "Size" },
    });

    const response = await addMerch(ctx, ctx.merch.id);
    assert.equal(response.statusCode, 400);
  });

  it("refuses another artist's merch", async () => {
    const ctx = await setUp();
    const { user: other } = await createUser({ email: "other@test.com" });
    const otherArtist = await createArtist(other.id, { urlSlug: "other" });
    const otherMerch = await createMerch(otherArtist.id);

    const response = await addMerch(ctx, otherMerch.id);
    assert.equal(response.statusCode, 400);
  });

  it("removes merch from a tier", async () => {
    const ctx = await setUp();
    await prisma.subscriptionTierMerch.create({
      data: { tierId: ctx.tier.id, merchId: ctx.merch.id },
    });

    const response = await requestApp
      .delete(
        `manage/artists/${ctx.artist.id}/subscriptionTiers/${ctx.tier.id}/merch?merchId=${ctx.merch.id}`
      )
      .set("Cookie", [`jwt=${ctx.accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 200);
    assert.equal(await prisma.subscriptionTierMerch.count(), 0);
  });

  const saveTier = (
    { accessToken, artist, tier }: Awaited<ReturnType<typeof setUp>>,
    body: object
  ) =>
    requestApp
      .put(`manage/artists/${artist.id}/subscriptionTiers/${tier.id}`)
      .send({ name: tier.name, minAmount: 500, ...body })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

  it("refuses to stop collecting addresses while the tier has merch", async () => {
    const ctx = await setUp();
    await prisma.subscriptionTierMerch.create({
      data: { tierId: ctx.tier.id, merchId: ctx.merch.id },
    });

    const response = await saveTier(ctx, { collectAddress: false });

    assert.equal(response.statusCode, 400);
    const tier = await prisma.profileSubscriptionTier.findUnique({
      where: { id: ctx.tier.id },
    });
    assert.equal(tier?.collectAddress, true);
  });

  it("keeps collecting addresses when a save leaves it out", async () => {
    const ctx = await setUp();

    const response = await saveTier(ctx, {});

    assert.equal(response.statusCode, 200);
    const tier = await prisma.profileSubscriptionTier.findUnique({
      where: { id: ctx.tier.id },
    });
    assert.equal(tier?.collectAddress, true);
  });
});
