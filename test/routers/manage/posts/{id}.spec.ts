import assert from "node:assert";

import prisma from "@mirlo/prisma";
import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";
import request from "supertest";

import {
  clearTables,
  createProfile,
  createPost,
  createPostImage,
  createTrack,
  createTrackGroup,
  createUser,
} from "../../../utils";

const baseURL = `${process.env.API_DOMAIN}/v1/`;
const requestApp = request(baseURL);

describe("manage/posts/{postId}", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  describe("PUT", () => {
    it("should not PUT for a non-admin user", async () => {
      const { user: owner } = await createUser({
        email: "owner@test.com",
      });

      const { accessToken: nonAdminToken } = await createUser({
        email: "test@test.com",
      });

      const profile = await createProfile(owner.id);
      const post = await createPost(profile.id);
      const response = await requestApp
        .put(`manage/posts/${post.id}`)
        .send({
          title: "new title",
        })
        .set("Cookie", [`jwt=${nonAdminToken}`])
        .set("Accept", "application/json");

      assert.equal(response.body.error, "Post must belong to user");
      assert.equal(response.statusCode, 401);
    });

    it("should not PUT for a non-admin user", async () => {
      const { user: owner } = await createUser({
        email: "owner@test.com",
      });

      const { accessToken: adminToken } = await createUser({
        email: "test@test.com",
        isAdmin: true,
      });

      const profile = await createProfile(owner.id);
      const post = await createPost(profile.id);
      const response = await requestApp
        .put(`manage/posts/${post.id}`)
        .send({
          title: "new title",
        })
        .set("Cookie", [`jwt=${adminToken}`])
        .set("Accept", "application/json");

      assert.equal(response.body.result.title, "new title");
      assert.equal(response.statusCode, 200);
    });

    it("should not attach a local track for a player from another instance", async () => {
      const { user, accessToken } = await createUser({
        email: "test@test.com",
      });
      const profile = await createProfile(user.id);
      const post = await createPost(profile.id);

      const response = await requestApp
        .put(`manage/posts/${post.id}`)
        .send({
          content:
            '<iframe src="https://other.example/widget/track/123456"></iframe>',
        })
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.equal(
        await prisma.postTrack.count({ where: { postId: post.id } }),
        0
      );
    });

    it("should attach the track of a player from this instance", async () => {
      const { user, accessToken } = await createUser({
        email: "test@test.com",
      });
      const profile = await createProfile(user.id);
      const post = await createPost(profile.id);
      const trackGroup = await createTrackGroup(profile.id);
      const track = await createTrack(trackGroup.id);

      const response = await requestApp
        .put(`manage/posts/${post.id}`)
        .send({
          content: `<iframe src="/widget/track/${track.id}"></iframe>`,
        })
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.deepEqual(
        (await prisma.postTrack.findMany({ where: { postId: post.id } })).map(
          (postTrack) => postTrack.trackId
        ),
        [track.id]
      );
    });

    it("should PUT / a new title", async () => {
      const { user, accessToken } = await createUser({
        email: "test@test.com",
      });

      const profile = await createProfile(user.id);
      const post = await createPost(profile.id);
      const response = await requestApp
        .put(`manage/posts/${post.id}`)
        .send({
          title: "new title",
        })
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.deepEqual(response.body.result.title, "new title");
      assert(response.statusCode === 200);
    });

    it("should PUT / strip scripts from the content but keep embeds", async () => {
      const { user, accessToken } = await createUser({
        email: "test@test.com",
      });
      const profile = await createProfile(user.id);
      const post = await createPost(profile.id);

      const response = await requestApp
        .put(`manage/posts/${post.id}`)
        .send({
          content: `<p onmouseover="alert(1)">Hi</p><iframe srcdoc="<script>alert(2)</script>"></iframe><iframe src="https://www.youtube-nocookie.com/embed/abc" data-embed-type="youtube"></iframe>`,
        })
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      const stored = await prisma.post.findFirst({ where: { id: post.id } });
      assert.equal(
        stored?.content,
        `<p>Hi</p><iframe allow="autoplay; fullscreen"></iframe><iframe src="https://www.youtube-nocookie.com/embed/abc" data-embed-type="youtube" allow="autoplay; fullscreen"></iframe>`
      );
    });

    it("should PUT / save featuredImageCredit and return it from the public GET", async () => {
      const { user, accessToken } = await createUser({
        email: "test@test.com",
      });

      const profile = await createProfile(user.id);
      const post = await createPost(profile.id, { isDraft: false });
      const response = await requestApp
        .put(`manage/posts/${post.id}`)
        .send({ featuredImageCredit: "Illustration by Jane Doe" })
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.equal(
        response.body.result.featuredImageCredit,
        "Illustration by Jane Doe"
      );

      const publicResponse = await requestApp
        .get(`posts/${post.id}`)
        .set("Accept", "application/json");

      assert.equal(publicResponse.statusCode, 200);
      assert.equal(
        publicResponse.body.result.featuredImageCredit,
        "Illustration by Jane Doe"
      );
    });

    it("should PUT / generate a urlSlug from the title when post has none", async () => {
      const { user, accessToken } = await createUser({
        email: "test@test.com",
      });

      const profile = await createProfile(user.id);
      const post = await prisma.post.create({
        data: {
          title: "",
          profileId: profile.id,
          isPublic: true,
          urlSlug: null,
          content: "The content",
          isDraft: true,
          publishedAt: new Date(),
        },
      });
      assert.equal(post.urlSlug, null);

      const response = await requestApp
        .put(`manage/posts/${post.id}`)
        .send({
          title: "My Great Post",
          urlSlug: null,
        })
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.result.urlSlug, "my-great-post");
    });

    it("should PUT / generate a urlSlug when urlSlug is sent as empty string", async () => {
      const { user, accessToken } = await createUser({
        email: "test@test.com",
      });

      const profile = await createProfile(user.id);
      const post = await prisma.post.create({
        data: {
          title: "",
          profileId: profile.id,
          isPublic: true,
          urlSlug: null,
          content: "The content",
          isDraft: true,
          publishedAt: new Date(),
        },
      });

      const response = await requestApp
        .put(`manage/posts/${post.id}`)
        .send({
          title: "My Great Post",
          urlSlug: "",
        })
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.result.urlSlug, "my-great-post");
    });

    it("should PUT / handle a non-existing minimum tier", async () => {
      const { user, accessToken } = await createUser({
        email: "test@test.com",
      });

      const profile = await createProfile(user.id);
      const post = await createPost(profile.id);
      const response = await requestApp
        .put(`manage/posts/${post.id}`)
        .send({
          minimumSubscriptionTierId: 0,
        })
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.deepEqual(
        response.body.error,
        "That subscription tier isn't associated with the artist"
      );
      assert(response.statusCode === 400);
    });

    it("should PUT / handle existing minimum tier", async () => {
      const { user, accessToken } = await createUser({
        email: "test@test.com",
      });

      const profile = await createProfile(user.id, {
        subscriptionTiers: {
          create: {
            name: "a tier",
          },
        },
      });

      const post = await createPost(profile.id);
      const response = await requestApp
        .put(`manage/posts/${post.id}`)
        .send({
          minimumSubscriptionTierId: profile.subscriptionTiers[0].id,
        })
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");
      assert.deepEqual(
        response.body.result.minimumSubscriptionTierId,
        profile.subscriptionTiers[0].id
      );
      assert.deepEqual(response.body.result.title, post.title);
      assert(response.statusCode === 200);
    });

    // #1253: a post can be addressed to any set of the artist's tiers.
    it("should PUT / set several subscription tiers on a post", async () => {
      const { user, accessToken } = await createUser({
        email: "test@test.com",
      });

      const profile = await createProfile(user.id, {
        subscriptionTiers: {
          create: [{ name: "a tier" }, { name: "another tier" }],
        },
      });

      const post = await createPost(profile.id);
      const tierIds = profile.subscriptionTiers.map((t) => t.id);
      const response = await requestApp
        .put(`manage/posts/${post.id}`)
        .send({ postSubscriptionTierIds: tierIds })
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      const saved = await prisma.postSubscriptionTier.findMany({
        where: { postId: post.id },
      });
      assert.deepEqual(
        saved.map((t) => t.profileSubscriptionTierId).sort(),
        [...tierIds].sort()
      );
    });

    it("should PUT / clear the legacy minimum tier once explicit tiers are set", async () => {
      const { user, accessToken } = await createUser({
        email: "test@test.com",
      });

      const profile = await createProfile(user.id, {
        subscriptionTiers: {
          create: [{ name: "a tier" }, { name: "another tier" }],
        },
      });

      const post = await createPost(profile.id, {
        minimumSubscriptionTierId: profile.subscriptionTiers[0].id,
      });

      const response = await requestApp
        .put(`manage/posts/${post.id}`)
        .send({
          postSubscriptionTierIds: [profile.subscriptionTiers[1].id],
        })
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      const updated = await prisma.post.findFirstOrThrow({
        where: { id: post.id },
      });
      assert.equal(updated.minimumSubscriptionTierId, null);
    });

    it("should PUT / remove tiers that are no longer selected", async () => {
      const { user, accessToken } = await createUser({
        email: "test@test.com",
      });

      const profile = await createProfile(user.id, {
        subscriptionTiers: {
          create: [{ name: "a tier" }, { name: "another tier" }],
        },
      });

      const post = await createPost(profile.id);
      const tierIds = profile.subscriptionTiers.map((t) => t.id);

      await requestApp
        .put(`manage/posts/${post.id}`)
        .send({ postSubscriptionTierIds: tierIds })
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      await requestApp
        .put(`manage/posts/${post.id}`)
        .send({ postSubscriptionTierIds: [] })
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      const saved = await prisma.postSubscriptionTier.findMany({
        where: { postId: post.id },
      });
      assert.equal(saved.length, 0);
    });

    it("should PUT / reject a tier belonging to another artist", async () => {
      const { user, accessToken } = await createUser({
        email: "test@test.com",
      });
      const { user: otherUser } = await createUser({
        email: "other@test.com",
      });

      const profile = await createProfile(user.id);
      const otherProfile = await createProfile(otherUser.id, {
        urlSlug: "other-artist",
        subscriptionTiers: { create: { name: "their tier" } },
      });

      const post = await createPost(profile.id);
      const response = await requestApp
        .put(`manage/posts/${post.id}`)
        .send({
          postSubscriptionTierIds: [otherProfile.subscriptionTiers[0].id],
        })
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 400);
    });

    it("should PUT and update shouldSendEmail", async () => {
      const { user, accessToken } = await createUser({
        email: "test@test.com",
      });

      const profile = await createProfile(user.id, {
        subscriptionTiers: {
          create: {
            name: "a tier",
          },
        },
      });

      const post = await createPost(profile.id, {
        shouldSendEmail: true,
      });
      assert.equal(post.shouldSendEmail, true);

      const response = await requestApp
        .put(`manage/posts/${post.id}`)
        .send({
          shouldSendEmail: false,
        })
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.body.result.shouldSendEmail, false);
      assert.equal(response.statusCode, 200);
      const refreshedPost = await prisma.post.findFirst({
        where: {
          id: post.id,
        },
      });
      assert.equal(refreshedPost?.shouldSendEmail, false);
    });

    it("should PUT and remove unused images", async () => {
      const { user, accessToken } = await createUser({
        email: "test@test.com",
      });

      const profile = await createProfile(user.id, {
        subscriptionTiers: {
          create: {
            name: "a tier",
          },
        },
      });

      const post = await createPost(profile.id, {
        shouldSendEmail: true,
      });

      const image1 = await createPostImage(post);

      const image2 = await createPostImage(post);
      await prisma.post.update({
        where: {
          id: post.id,
        },
        data: {
          featuredImageId: image2.id,
        },
      });

      await createPostImage(post);

      const firstConfirmation = await prisma.postImage.findMany({
        where: {
          postId: post.id,
        },
      });
      assert.equal(firstConfirmation.length, 3);

      await requestApp
        .put(`manage/posts/${post.id}`)
        .send({
          content: `<html><img src="${image1.url[0]}"/></html>`,
        })
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      const refetchedImages = await prisma.postImage.findMany({
        where: {
          postId: post.id,
        },
      });
      assert.equal(refetchedImages.length, 2);
    });

    it("should PUT and store image ids in the content", async () => {
      const { user, accessToken } = await createUser({
        email: "test@test.com",
      });
      const profile = await createProfile(user.id);
      const post = await createPost(profile.id);
      const image = await createPostImage(post, { extension: "png" });
      const staleSrc = `https://old-cdn.example.com/file/post-images/${image.id}.png`;

      const response = await requestApp
        .put(`manage/posts/${post.id}`)
        .send({
          content: `<p>Hi</p><img src="${staleSrc}"><img src="https://example.org/cat.gif">`,
        })
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert.equal(response.statusCode, 200);
      const stored = await prisma.post.findFirst({ where: { id: post.id } });
      assert.equal(
        stored?.content,
        `<p>Hi</p><img src="${staleSrc}" data-image-id="${image.id}"><img src="https://example.org/cat.gif">`
      );
      assert(!response.body.result.content.includes(staleSrc));
      assert(response.body.result.content.includes(`${image.id}.png"`));
    });
  });

  describe("DELETE", () => {
    it("should DELETE a post", async () => {
      const { user, accessToken } = await createUser({
        email: "test@test.com",
      });

      const profile = await createProfile(user.id);
      const post = await createPost(profile.id);
      const response = await requestApp
        .delete(`manage/posts/${post.id}`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert(response.statusCode === 200);
      const refetchedPost = await prisma.post.findFirst({
        where: {
          id: post.id,
        },
      });

      assert.equal(refetchedPost, null);
    });

    it("should DELETE a posts images", async () => {
      const { user, accessToken } = await createUser({
        email: "test@test.com",
      });

      const profile = await createProfile(user.id);
      const post = await createPost(profile.id);

      const image = await createPostImage(post);

      const response = await requestApp
        .delete(`manage/posts/${post.id}`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

      assert(response.statusCode === 200);
      const fetchedImage = await prisma.postImage.findFirst({
        where: {
          imageId: image.id,
        },
      });

      assert.equal(fetchedImage, null);
    });
  });
});
