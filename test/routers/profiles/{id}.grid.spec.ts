import assert from "node:assert";

import prisma from "@mirlo/prisma";
import * as dotenv from "dotenv";
dotenv.config();
import { after, describe, it } from "mocha";

import { yearGridImagesQueue } from "../../../src/queues/year-grid-images-queue";
import {
  clearTables,
  createProfile,
  createTrackGroup,
  createUser,
  createUserTrackGroupPurchase,
} from "../../utils";
import { requestApp } from "../utils";

const supportedAt = new Date("2026-06-01");

const purchase = (userId: number, trackGroupId: number, amount = 500) =>
  createUserTrackGroupPurchase(userId, trackGroupId, {
    amount,
    createdAt: supportedAt,
  });

const putGrid = (
  profileId: number | string,
  accessToken: string,
  body: object,
  year: number | string = 2026
) =>
  requestApp
    .put(`manage/profiles/${profileId}/grid/year/${year}`)
    .set("Cookie", [`jwt=${accessToken}`])
    .set("Accept", "application/json")
    .send(body);

const getDraft = (
  profileId: number,
  accessToken: string,
  year: number | string = 2026
) =>
  requestApp
    .get(`manage/profiles/${profileId}/grid/year/${year}`)
    .set("Cookie", [`jwt=${accessToken}`])
    .set("Accept", "application/json");

const getGrid = (profileId: number | string, year: number | string = 2026) =>
  requestApp
    .get(`profiles/${profileId}/grid/year/${year}`)
    .set("Accept", "application/json");

const setUp = async () => {
  const { user: fan, accessToken } = await createUser({
    email: "fan@test.com",
  });
  const listener = await createProfile(fan.id, {
    urlSlug: "fan",
    isListenerProfile: true,
  });
  const { user: artistUser } = await createUser({
    email: "artist@test.com",
  });
  const first = await createProfile(artistUser.id, { urlSlug: "first" });
  const second = await createProfile(artistUser.id, { urlSlug: "second" });
  const firstRelease = await createTrackGroup(first.id, { urlSlug: "one" });
  const secondRelease = await createTrackGroup(second.id, { urlSlug: "two" });
  await purchase(fan.id, firstRelease.id, 0);
  await purchase(fan.id, secondRelease.id);
  return {
    fan,
    accessToken,
    listener,
    first,
    second,
    firstRelease,
    secondRelease,
  };
};

const queuedGridIds = async () =>
  (await yearGridImagesQueue.getJobs(["waiting", "delayed"])).map(
    (job) => job.data.yearGridId
  );

describe("profiles/{id}/grid/year/{year}", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
    await yearGridImagesQueue.drain();
  });

  after(async () => {
    await yearGridImagesQueue.close();
  });

  it("queues the images when a grid is published", async () => {
    const { accessToken, listener, first } = await setUp();

    await putGrid(listener.id, accessToken, {
      kind: "ARTISTS",
      items: [first.id],
      published: false,
    });
    assert.deepEqual(await queuedGridIds(), []);

    const published = await putGrid(listener.id, accessToken, {
      kind: "ARTISTS",
      items: [first.id],
      published: true,
    });
    assert.deepEqual(await queuedGridIds(), [published.body.result.id]);
    const [job] = await yearGridImagesQueue.getJobs(["waiting", "delayed"]);
    assert.equal(published.body.result.imageJobId, job.id);
  });

  it("saves an artist grid and shows it once published, in the saved order", async () => {
    const { accessToken, listener, first, second } = await setUp();

    const draft = await putGrid(listener.id, accessToken, {
      kind: "ARTISTS",
      items: [second.id, first.id, second.id],
      headline: "  My year  ",
      description: "  Mostly tapes  ",
      published: false,
    });
    const hidden = await getGrid(listener.id);
    const published = await putGrid(listener.id, accessToken, {
      kind: "ARTISTS",
      items: [second.id, first.id],
      description: "Mostly tapes, honestly",
      published: true,
    });
    const shown = await getGrid("fan");

    assert.equal(draft.statusCode, 200);
    assert.deepEqual(draft.body.result.items, [second.id, first.id]);
    assert.equal(draft.body.result.headline, "My year");
    assert.equal(draft.body.result.description, "Mostly tapes");
    assert.equal(draft.body.result.publishedAt, null);
    assert.equal(hidden.statusCode, 404);
    assert.equal(published.statusCode, 200);
    assert.equal(await prisma.yearGrid.count(), 1);
    assert.equal(shown.statusCode, 200);
    assert.deepEqual(Object.keys(shown.body.result).sort(), [
      "description",
      "headline",
      "items",
      "kind",
      "ogImageUrl",
      "rows",
      "storyImageUrl",
      "year",
    ]);
    assert.deepEqual(
      shown.body.result.items.map((p: { id: number }) => p.id),
      [second.id, first.id]
    );
    assert.deepEqual(shown.body.result.rows, [1, 1]);
    assert.equal(shown.body.result.headline, null);
    assert.equal(shown.body.result.description, "Mostly tapes, honestly");
  });

  it("drops releases that are no longer public", async () => {
    const { accessToken, listener, firstRelease, secondRelease } =
      await setUp();

    const saved = await putGrid(listener.id, accessToken, {
      kind: "RELEASES",
      items: [firstRelease.id, secondRelease.id],
      published: true,
    });
    await prisma.trackGroup.update({
      where: { id: firstRelease.id },
      data: { isPublic: false },
    });
    const shown = await getGrid(listener.id);

    assert.equal(saved.statusCode, 200);
    assert.deepEqual(
      shown.body.result.items.map((tg: { id: number }) => tg.id),
      [secondRelease.id]
    );
    assert.ok(shown.body.result.items[0].cover.sizes);
    assert.deepEqual(shown.body.result.rows, [1]);
  });

  it("rejects items the owner didn't support that year", async () => {
    const { accessToken, listener, first, secondRelease } = await setUp();
    const { user: otherArtist } = await createUser({
      email: "other@test.com",
    });
    const stranger = await createProfile(otherArtist.id, {
      urlSlug: "stranger",
    });

    const notSupported = await putGrid(listener.id, accessToken, {
      kind: "ARTISTS",
      items: [first.id, stranger.id],
      published: true,
    });
    const wrongYear = await putGrid(
      listener.id,
      accessToken,
      { kind: "ARTISTS", items: [first.id], published: true },
      2025
    );
    const wrongKind = await putGrid(listener.id, accessToken, {
      kind: "ARTISTS",
      items: [secondRelease.id],
      published: true,
    });

    assert.equal(notSupported.statusCode, 400);
    assert.equal(wrongYear.statusCode, 400);
    assert.equal(wrongKind.statusCode, 400);
    assert.equal(await prisma.yearGrid.count(), 0);
  });

  it("rejects a year that isn't a number", async () => {
    const { accessToken, listener, first } = await setUp();
    const body = { kind: "ARTISTS", items: [first.id], published: true };

    const put = await putGrid(listener.id, accessToken, body, "soon");
    const draft = await getDraft(listener.id, accessToken, "soon");
    const shown = await getGrid(listener.id, "soon");

    assert.equal(put.statusCode, 400);
    assert.equal(draft.statusCode, 400);
    assert.equal(shown.statusCode, 400);
    assert.equal(await prisma.yearGrid.count(), 0);
  });

  it("only lets the owner save, only on a listener profile, with a short headline and description", async () => {
    const { fan, accessToken, listener, first } = await setUp();
    const artistProfile = await createProfile(fan.id, { urlSlug: "band" });
    const { accessToken: otherToken } = await createUser({
      email: "someone@test.com",
    });
    const body = { kind: "ARTISTS", items: [first.id], published: true };

    const other = await putGrid(listener.id, otherToken, body);
    const notListener = await putGrid(artistProfile.id, accessToken, body);
    const longHeadline = await putGrid(listener.id, accessToken, {
      ...body,
      headline: "x".repeat(81),
    });
    const longDescription = await putGrid(listener.id, accessToken, {
      ...body,
      description: "x".repeat(151),
    });
    const badKind = await putGrid(listener.id, accessToken, {
      ...body,
      kind: "TRACKS",
    });

    assert.equal(other.statusCode, 403);
    assert.equal(notListener.statusCode, 400);
    assert.equal(longHeadline.statusCode, 400);
    assert.equal(longDescription.statusCode, 400);
    assert.equal(badKind.statusCode, 400);
    assert.equal(await prisma.yearGrid.count(), 0);
  });

  it("lets only the owner load an unpublished grid", async () => {
    const { accessToken, listener, first } = await setUp();
    const { accessToken: otherToken } = await createUser({
      email: "other@test.com",
    });

    const empty = await getDraft(listener.id, accessToken);
    await putGrid(listener.id, accessToken, {
      kind: "ARTISTS",
      items: [first.id],
      headline: "Draft",
      published: false,
    });
    const draft = await getDraft(listener.id, accessToken);
    const other = await getDraft(listener.id, otherToken);

    assert.equal(empty.statusCode, 200);
    assert.equal(empty.body.result, null);
    assert.equal(draft.statusCode, 200);
    assert.deepEqual(draft.body.result.items, [first.id]);
    assert.equal(draft.body.result.headline, "Draft");
    assert.equal(draft.body.result.publishedAt, null);
    assert.equal(other.statusCode, 403);
  });

  it("keeps the shared images until new ones are ready, and takes them down on unpublish", async () => {
    const { accessToken, listener, first } = await setUp();
    const body = { kind: "ARTISTS", items: [first.id] };
    const published = await putGrid(listener.id, accessToken, {
      ...body,
      published: true,
    });
    const image = (dimensions: string) =>
      prisma.image.create({
        data: { url: ["old.png"], dimensions, profileId: listener.id },
      });
    const story = await image("story");
    const og = await image("og");
    await prisma.yearGrid.update({
      where: { id: published.body.result.id },
      data: { storyImageId: story.id, ogImageId: og.id },
    });

    const republished = await putGrid(listener.id, accessToken, {
      ...body,
      published: true,
    });
    assert.equal(republished.body.result.storyImageId, story.id);
    assert.equal(republished.body.result.ogImageId, og.id);

    const unpublished = await putGrid(listener.id, accessToken, {
      ...body,
      published: false,
    });

    assert.equal(unpublished.statusCode, 200);
    assert.equal(unpublished.body.result.storyImageId, null);
    assert.equal(unpublished.body.result.ogImageId, null);
    assert.equal(
      await prisma.image.findFirst({ where: { id: story.id } }),
      null
    );
    assert.equal(await prisma.image.findFirst({ where: { id: og.id } }), null);
  });

  it("needs 1 to 30 items to publish, in a year that has started", async () => {
    const { accessToken, listener, first } = await setUp();
    const body = { kind: "ARTISTS", items: [first.id], published: true };

    const empty = await putGrid(listener.id, accessToken, {
      ...body,
      items: [],
    });
    const emptyDraft = await putGrid(listener.id, accessToken, {
      ...body,
      items: [],
      published: false,
    });
    const tooMany = await putGrid(listener.id, accessToken, {
      ...body,
      items: Array.from({ length: 31 }, (_, i) => i + 1),
    });
    const future = await putGrid(
      listener.id,
      accessToken,
      body,
      new Date().getUTCFullYear() + 1
    );
    const huge = await putGrid(listener.id, accessToken, body, 3000000000);

    assert.equal(empty.statusCode, 400);
    assert.equal(emptyDraft.statusCode, 200);
    assert.equal(tooMany.statusCode, 400);
    assert.equal(future.statusCode, 400);
    assert.equal(huge.statusCode, 400);
    assert.equal(await prisma.yearGrid.count({ where: { year: 2026 } }), 1);
    assert.equal(await prisma.yearGrid.count(), 1);
  });
});
