import assert from "node:assert";

import { faker } from "@faker-js/faker";
import prisma from "@mirlo/prisma";
import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";

import {
  clearTables,
  createProfile,
  createPost,
  createPostImage,
  createTrack,
  createTrackGroup,
  createUser,
  createUserTrackGroupPurchase,
  createUserTrackPurchase,
} from "../../utils";
import { requestApp } from "../utils";

describe("posts/{id}", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  describe("/", () => {
    it("should GET / 404", async () => {
      const response = await requestApp
        .get("posts/1")
        .set("Accept", "application/json");

      assert(response.statusCode === 404);
    });

    it("should GET / 200", async () => {
      const { user } = await createUser({
        email: "artist@artist.com",
      });
      const profile = await createProfile(user.id);
      const post = await createPost(profile.id, { isDraft: false });

      const response = await requestApp
        .get(`posts/${post.id}`)
        .set("Accept", "application/json");

      assert.equal(response.body.result.id, post.id);
      assert.equal(response.statusCode, 200);
    });

    it("should GET / 404 when the artist is disabled", async () => {
      const { user } = await createUser({ email: "artist@artist.com" });
      const profile = await createProfile(user.id, { enabled: false });
      const post = await createPost(profile.id, { isDraft: false });

      const response = await requestApp
        .get(`posts/${post.id}`)
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 404);
    });

    it("should GET / 200 for an admin when the artist is disabled", async () => {
      const { user } = await createUser({ email: "artist@artist.com" });
      const profile = await createProfile(user.id, { enabled: false });
      const post = await createPost(profile.id, { isDraft: false });
      const { accessToken } = await createUser({
        email: "admin@admin.com",
        isAdmin: true,
      });

      const response = await requestApp
        .get(`posts/${post.id}`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.result.id, post.id);
    });

    it("should GET / 200 for a post without an artist", async () => {
      const post = await prisma.post.create({
        data: { title: "Platform news", isDraft: false, isPublic: true },
      });

      const response = await requestApp
        .get(`posts/${post.id}`)
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.result.id, post.id);
    });

    it("should GET / 404 if draft", async () => {
      const { user } = await createUser({
        email: "artist@artist.com",
      });
      const profile = await createProfile(user.id);
      const post = await createPost(profile.id);

      const response = await requestApp
        .get(`posts/${post.id}`)
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 404);
    });

    it("should GET / and show content if public", async () => {
      const testContent = faker.lorem.paragraph();
      const { user } = await createUser({
        email: "artist@artist.com",
      });
      const profile = await createProfile(user.id);
      const post = await createPost(profile.id, {
        content: testContent,
        isDraft: false,
      });

      const response = await requestApp
        .get(`posts/${post.id}`)
        .set("Accept", "application/json");

      assert.equal(response.body.result.content, testContent);
    });

    it("should GET / and rebuild image urls from their ids", async () => {
      const { user } = await createUser({
        email: "artist@artist.com",
      });
      const profile = await createProfile(user.id);
      const post = await createPost(profile.id, { isDraft: false });
      const image = await createPostImage(post);
      const staleSrc = `https://old-cdn.example.com/post-images/${image.id}.jpg`;
      await prisma.post.update({
        where: { id: post.id },
        data: {
          content: `<p>Hi</p><img data-image-id="${image.id}" src="${staleSrc}">`,
        },
      });

      const response = await requestApp
        .get(`posts/${post.id}`)
        .set("Accept", "application/json");

      const { content, images } = response.body.result;
      assert(content.includes(`data-image-id="${image.id}"`));
      assert(content.includes(`${image.id}.jpg"`));
      assert(!content.includes(staleSrc));
      assert.equal(images, undefined);
    });

    it("should GET / serve a migrated featured image from its key prefix", async () => {
      const { user } = await createUser({
        email: "artist@artist.com",
      });
      const profile = await createProfile(user.id);
      const post = await createPost(profile.id, { isDraft: false });
      const image = await createPostImage(post, {
        extension: "gif",
        keyPrefix: "post-images",
      });
      await prisma.post.update({
        where: { id: post.id },
        data: { featuredImageId: image.id },
      });

      const response = await requestApp
        .get(`posts/${post.id}`)
        .set("Accept", "application/json");

      assert.match(
        response.body.result.featuredImage.src,
        new RegExp(`/post-images/${image.id}\\.gif$`)
      );
    });

    it("should GET / send hide content boolean if not public", async () => {
      const testContent = faker.lorem.paragraph();
      const { user } = await createUser({
        email: "artist@artist.com",
      });
      const profile = await createProfile(user.id);
      const post = await createPost(profile.id, {
        isDraft: false,
        isPublic: false,
        content: testContent,
        publishedAt: faker.date.past(),
      });

      const response = await requestApp
        .get(`posts/${post.id}`)
        .set("Accept", "application/json");

      assert.equal(response.body.result.content, null);
      assert.equal(response.body.result.isContentHidden, true);
    });

    it("should GET / without tracks whose artist has been deleted", async () => {
      const { user } = await createUser({ email: "artist@artist.com" });
      const profile = await createProfile(user.id);
      const post = await createPost(profile.id, {
        isDraft: false,
        isPublic: true,
      });

      const trackGroup = await createTrackGroup(profile.id);
      const visibleTrack = await createTrack(trackGroup.id);

      const { user: leftUser } = await createUser({
        email: "left@artist.com",
      });
      const leftProfile = await createProfile(leftUser.id, {
        urlSlug: "left-artist",
      });
      const leftTrackGroup = await createTrackGroup(leftProfile.id);
      const leftTrack = await createTrack(leftTrackGroup.id);
      await prisma.profile.update({
        where: { id: leftProfile.id },
        data: { deletedAt: new Date() },
      });

      await prisma.postTrack.createMany({
        data: [
          { postId: post.id, trackId: visibleTrack.id, order: 0 },
          { postId: post.id, trackId: leftTrack.id, order: 1 },
        ],
      });

      const response = await requestApp
        .get(`posts/${post.id}`)
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.deepEqual(
        response.body.result.tracks.map((t: { trackId: number }) => t.trackId),
        [visibleTrack.id]
      );
    });

    it("should GET / without other users' purchases on tracks", async () => {
      const { user } = await createUser({ email: "artist@artist.com" });
      const profile = await createProfile(user.id);
      const post = await createPost(profile.id, {
        isDraft: false,
        isPublic: true,
      });
      const trackGroup = await createTrackGroup(profile.id);
      const track = await createTrack(trackGroup.id);
      await prisma.postTrack.create({
        data: { postId: post.id, trackId: track.id, order: 0 },
      });

      const { user: buyer } = await createUser({ email: "buyer@fan.com" });
      await createUserTrackGroupPurchase(buyer.id, trackGroup.id);
      await createUserTrackPurchase(buyer.id, track.id);

      const response = await requestApp
        .get(`posts/${post.id}`)
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.result.tracks.length, 1);
      assert(!JSON.stringify(response.body.result.tracks).includes("userId"));
    });
  });
});
