import assert from "node:assert";

import prisma from "@mirlo/prisma";
import * as dotenv from "dotenv";
dotenv.config();
import { beforeEach, describe, it } from "mocha";
import request from "supertest";

import { getSiteSettings } from "../../../../src/utils/settings";
import {
  clearTables,
  createPost,
  createProfile,
  createUser,
} from "../../../utils";

const requestApp = request(`${process.env.API_DOMAIN}/v1/`);

const setup = async () => {
  const { user, accessToken } = await createUser({
    email: "artist@artist.com",
  });
  const profile = await createProfile(user.id);
  const send = (
    method: "get" | "post" | "put",
    path: string,
    body?: object,
    token = accessToken
  ) =>
    requestApp[method](path)
      .send(body)
      .set("Cookie", [`jwt=${token}`])
      .set("Accept", "application/json");
  const importedPost = async (
    data?: Parameters<typeof createPost>[1],
    origin = "mirlo:https://mirlo.example/post/7"
  ) => {
    const post = await createPost(profile.id, data);
    await prisma.importedPost.create({ data: { postId: post.id, origin } });
    return post;
  };
  const complete = (postId: number, body: object, token?: string) =>
    send(
      "put",
      `manage/artists/${profile.id}/importedPosts/${postId}/complete`,
      body,
      token
    );
  const importPost = (body: object = {}) =>
    send("post", `manage/artists/${profile.id}/posts`, {
      title: "Studio",
      publishedAt: "2025-06-10T10:00:00.000Z",
      importOrigin: "mirlo:https://mirlo.example/post/7",
      ...body,
    });
  const stored = (postId: number) =>
    prisma.post.findUniqueOrThrow({
      where: { id: postId },
      include: { postSubscriptionTiers: true },
    });
  return { profile, send, importedPost, complete, importPost, stored };
};

describe("manage/artists/{artistId}/importedPosts", () => {
  beforeEach(async () => {
    await clearTables();
  });

  it("records where an imported post comes from", async () => {
    const { profile, send } = await setup();
    const created = await send("post", `manage/artists/${profile.id}/posts`, {
      title: "Studio",
      publishedAt: "2025-06-10T10:00:00.000Z",
      importOrigin: "mirlo:https://mirlo.example/post/7",
    });
    assert.equal(created.status, 200);

    const listed = await send(
      "get",
      `manage/artists/${profile.id}/importedPosts`
    );
    assert.deepEqual(listed.body.results, [
      {
        postId: created.body.result.id,
        origin: "mirlo:https://mirlo.example/post/7",
        completedAt: null,
      },
    ]);
  });

  it("publishes a past post published at the source as already announced", async () => {
    const { importPost, complete, stored } = await setup();
    const created = await importPost({ alreadyPublished: true });

    const done = await complete(created.body.result.id, { publish: true });
    assert.equal(done.status, 200);

    const post = await stored(created.body.result.id);
    assert.equal(post.isDraft, false);
    assert.equal(post.hasAnnounceEmailBeenSent, true);
  });

  it("keeps a post scheduled in the future announceable", async () => {
    const { importPost, complete, stored } = await setup();
    const created = await importPost({
      alreadyPublished: true,
      publishedAt: new Date(Date.now() + 86_400_000).toISOString(),
    });

    await complete(created.body.result.id, { publish: true });

    const post = await stored(created.body.result.id);
    assert.equal(post.isDraft, false);
    assert.equal(post.hasAnnounceEmailBeenSent, false);
  });

  it("only marks an imported post as announced", async () => {
    const { profile, send, importPost, stored } = await setup();
    const draft = await importPost({ alreadyPublished: false });
    const notImported = await send(
      "post",
      `manage/artists/${profile.id}/posts`,
      {
        title: "New",
        publishedAt: "2025-06-10T10:00:00.000Z",
        alreadyPublished: true,
      }
    );

    assert.equal(
      (await stored(draft.body.result.id)).hasAnnounceEmailBeenSent,
      false
    );
    assert.equal(
      (await stored(notImported.body.result.id)).hasAnnounceEmailBeenSent,
      false
    );
  });

  it("takes the audience of an imported post instead of the latest post's", async () => {
    const { profile, importPost, stored } = await setup();
    const tier = await prisma.profileSubscriptionTier.create({
      data: { profileId: profile.id, name: "Friends", minAmount: 500 },
    });
    const latest = await createPost(profile.id, { title: "Latest" });
    await prisma.post.update({
      where: { id: latest.id },
      data: { isDraft: false, minimumSubscriptionTierId: tier.id },
    });

    const open = await importPost();
    const restricted = await importPost({
      importOrigin: "mirlo:https://mirlo.example/post/8",
      postSubscriptionTierIds: [tier.id],
    });

    const openPost = await stored(open.body.result.id);
    assert.notEqual(openPost.minimumSubscriptionTierId, tier.id);
    assert.deepEqual(openPost.postSubscriptionTiers, []);
    assert.deepEqual(
      (await stored(restricted.body.result.id)).postSubscriptionTiers.map(
        (row) => row.profileSubscriptionTierId
      ),
      [tier.id]
    );
  });

  it("doesn't publish a post again once it is done", async () => {
    const { importPost, complete, stored } = await setup();
    const created = await importPost({ alreadyPublished: true });
    await complete(created.body.result.id, { publish: true });
    await prisma.post.update({
      where: { id: created.body.result.id },
      data: { isDraft: true },
    });

    const again = await complete(created.body.result.id, { publish: true });

    assert.equal(again.status, 404);
    assert.equal((await stored(created.body.result.id)).isDraft, true);
  });

  it("doesn't publish an imported post under defcon without rights", async () => {
    const { importedPost, complete, stored } = await setup();
    await prisma.user.update({
      where: { email: "artist@artist.com" },
      data: { canCreateArtists: false },
    });
    const post = await importedPost({ isDraft: true });
    const siteSettings = await getSiteSettings();
    await prisma.settings.update({
      where: { id: siteSettings.id },
      data: { defconLevel: 2 },
    });

    const response = await complete(post.id, { publish: true });

    assert.equal(response.status, 403);
    assert.equal((await stored(post.id)).isDraft, true);
  });

  it("gives an imported post a free address", async () => {
    const { profile, send } = await setup();
    await createPost(profile.id, { title: "Studio", urlSlug: "studio" });

    const imported = await send("post", `manage/artists/${profile.id}/posts`, {
      title: "Studio",
      urlSlug: "Studio",
      importOrigin: "mirlo:https://mirlo.example/post/7",
    });
    const created = await send("post", `manage/artists/${profile.id}/posts`, {
      title: "Other",
      urlSlug: "studio",
    });

    assert.equal(imported.body.result.urlSlug, "studio-2");
    assert.notEqual(created.body.result.urlSlug, "studio");
  });

  it("marks a post published at the source as announced even as a draft", async () => {
    const { importPost, complete, stored } = await setup();
    const created = await importPost({ alreadyPublished: true });

    await complete(created.body.result.id, {});

    const post = await stored(created.body.result.id);
    assert.equal(post.isDraft, true);
    assert.equal(post.hasAnnounceEmailBeenSent, true);
  });

  it("doesn't publish a deleted post", async () => {
    const { importedPost, complete } = await setup();
    const post = await importedPost();
    await prisma.post.update({
      where: { id: post.id },
      data: { deletedAt: new Date() },
    });

    const done = await complete(post.id, { publish: true });

    assert.equal(done.status, 404);
    const stored = await prisma.post.findFirstOrThrow({
      where: { id: post.id, deletedAt: {} },
    });
    assert.equal(stored.isDraft, true);
  });

  it("leaves a deleted imported post out so it can be imported again, and keeps another user out", async () => {
    const { profile, send, importedPost, complete } = await setup();
    const post = await importedPost(
      { title: "Gone" },
      "mirlo:https://mirlo.example/post/9"
    );
    await prisma.post.delete({ where: { id: post.id } });
    const { accessToken: otherToken } = await createUser({
      email: "other@other.com",
    });

    const listed = await send(
      "get",
      `manage/artists/${profile.id}/importedPosts`
    );
    assert.deepEqual(listed.body.results, []);
    const refused = await complete(post.id, {}, otherToken);
    assert.notEqual(refused.status, 200);
  });
});
