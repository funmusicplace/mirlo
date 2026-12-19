import assert from "node:assert";

import prisma from "@mirlo/prisma";
import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";

import { getSiteSettings } from "../../../src/utils/settings";
import {
  clearTables,
  createPost,
  createProfile,
  createTier,
  createTrackGroup,
  createUser,
} from "../../utils";
import { requestApp } from "../utils";

const createListener = async (accessToken: string) => {
  const response = await requestApp
    .post("manage/listenerProfile")
    .send({ urlSlug: "listener" })
    .set("Cookie", [`jwt=${accessToken}`])
    .set("Accept", "application/json");
  return response.body.result as { id: number };
};

const followTierOf = (profileId: number) =>
  prisma.profileSubscriptionTier.findFirstOrThrow({
    where: { profileId, isDefaultTier: true },
  });

describe("listener profile guards", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  it("refuses a tip to a listener profile before any payment", async () => {
    const { accessToken } = await createUser({ email: "listener@test.com" });
    const listener = await createListener(accessToken);

    const response = await requestApp
      .post("purchase")
      .send({ artistId: listener.id, items: [{ type: "tip", amount: 500 }] })
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 400);
    assert.equal(response.body.code, "profile_capability_missing");
  });

  it("refuses to turn a listener follow tier into a paid tier", async () => {
    const { accessToken } = await createUser({ email: "listener@test.com" });
    const listener = await createListener(accessToken);
    const tier = await followTierOf(listener.id);

    const response = await requestApp
      .put(`manage/artists/${listener.id}/subscriptionTiers/${tier.id}`)
      .send({ name: tier.name, minAmount: 500 })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 400);
    assert.equal(response.body.code, "profile_capability_missing");
  });

  it("refuses to edit a tier through another profile's URL", async () => {
    const { user, accessToken } = await createUser({
      email: "listener@test.com",
    });
    const artist = await createProfile(user.id, { urlSlug: "artist" });
    const listener = await createListener(accessToken);
    const tier = await followTierOf(listener.id);

    const response = await requestApp
      .put(`manage/artists/${artist.id}/subscriptionTiers/${tier.id}`)
      .send({ name: tier.name, minAmount: 500 })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 400);
    const unchanged = await followTierOf(listener.id);
    assert.equal(unchanged.minAmount, tier.minAmount);
  });

  it("refuses direct messages and tour dates on a listener profile but saves the rest", async () => {
    const { accessToken } = await createUser({ email: "listener@test.com" });
    const listener = await createListener(accessToken);
    const put = (body: object) =>
      requestApp
        .put(`manage/artists/${listener.id}`)
        .send(body)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

    assert.equal((await put({ allowDirectMessages: true })).statusCode, 400);
    assert.equal(
      (await put({ tourDates: [{ date: "2027-01-01", location: "Paris" }] }))
        .statusCode,
      400
    );
    const saved = await put({ bio: "Hello", allowDirectMessages: false });
    assert.equal(saved.statusCode, 200);
    assert.equal(saved.body.result.bio, "Hello");
  });

  it("refuses team, subscriber import and catalog export on a listener profile", async () => {
    const { accessToken } = await createUser({ email: "listener@test.com" });
    await createUser({ email: "friend@test.com" });
    const listener = await createListener(accessToken);
    const post = (path: string, body: object) =>
      requestApp
        .post(`manage/artists/${listener.id}/${path}`)
        .send(body)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

    for (const [path, body] of [
      ["managers", { email: "friend@test.com" }],
      [
        "subscribers",
        { confirmedNoSpam: true, subscribers: [{ email: "fan@test.com" }] },
      ],
      ["catalogExport", { format: "flac" }],
    ] as const) {
      const response = await post(path, body);
      assert.equal(response.statusCode, 400, path);
      assert.equal(response.body.code, "profile_capability_missing", path);
    }
  });

  it("refuses to put a listener profile on a label roster", async () => {
    const { user: labelUser, accessToken: labelToken } = await createUser({
      email: "label@test.com",
      isLabelAccount: true,
    });
    await createProfile(labelUser.id, { urlSlug: "label", type: "LABEL" });
    const { accessToken } = await createUser({ email: "listener@test.com" });
    const listener = await createListener(accessToken);

    const response = await requestApp
      .post(`manage/artists/${listener.id}/labels`)
      .send({ labelUserId: labelUser.id, isLabelApproved: true })
      .set("Cookie", [`jwt=${labelToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 400);
    assert.equal(response.body.code, "profile_capability_missing");
    assert.equal(await prisma.artistLabel.count(), 0);
  });

  it("refuses to publish a draft under defcon unless the account can create profiles", async () => {
    const draftFor = async (email: string, canCreateArtists: boolean) => {
      const { user, accessToken } = await createUser({
        email,
        canCreateArtists,
      });
      const listener = await createProfile(user.id, {
        urlSlug: email.split("@")[0],
        type: "LISTENER",
      });
      const draft = await createPost(listener.id, { isDraft: true });
      return { draft, accessToken };
    };
    const withoutRights = await draftFor("without-rights@test.com", false);
    const withRights = await draftFor("with-rights@test.com", true);
    const siteSettings = await getSiteSettings();
    await prisma.settings.update({
      where: { id: siteSettings.id },
      data: { defconLevel: 2 },
    });

    const publish = ({ draft, accessToken }: typeof withoutRights) =>
      requestApp
        .put(`manage/posts/${draft.id}/publish`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

    assert.equal((await publish(withoutRights)).statusCode, 403);
    assert.equal((await publish(withRights)).statusCode, 200);
    const stillDraft = await prisma.post.findUniqueOrThrow({
      where: { id: withoutRights.draft.id },
    });
    assert.equal(stillDraft.isDraft, true);
  });

  it("refuses to put a label profile on a label roster", async () => {
    const { user: labelUser, accessToken: labelToken } = await createUser({
      email: "label@test.com",
      isLabelAccount: true,
    });
    await createProfile(labelUser.id, { urlSlug: "label", type: "LABEL" });
    const { user: otherUser } = await createUser({ email: "other@test.com" });
    const otherLabel = await createProfile(otherUser.id, {
      urlSlug: "other-label",
      type: "LABEL",
    });

    const response = await requestApp
      .post(`manage/artists/${otherLabel.id}/labels`)
      .send({ labelUserId: labelUser.id, isLabelApproved: true })
      .set("Cookie", [`jwt=${labelToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 400);
    assert.equal(response.body.code, "profile_capability_missing");
  });

  it("refuses to edit a published post under defcon but allows drafts", async () => {
    const { accessToken } = await createUser({
      email: "listener@test.com",
      canCreateArtists: false,
    });
    const listener = await createListener(accessToken);
    const published = await createPost(listener.id, {
      isDraft: false,
      urlSlug: "published",
    });
    const draft = await createPost(listener.id, {
      isDraft: true,
      urlSlug: "draft",
    });
    const siteSettings = await getSiteSettings();
    await prisma.settings.update({
      where: { id: siteSettings.id },
      data: { defconLevel: 2 },
    });

    const edit = (postId: number) =>
      requestApp
        .put(`manage/posts/${postId}`)
        .send({ title: "Edited", content: "Edited" })
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

    assert.equal((await edit(published.id)).statusCode, 403);
    assert.equal((await edit(draft.id)).statusCode, 200);
    const attachTrack = await requestApp
      .put(`manage/posts/${published.id}/tracks`)
      .send({ trackId: 1 })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");
    assert.equal(attachTrack.statusCode, 403);
    const clearFeaturedImage = await requestApp
      .put(`manage/posts/${published.id}/featuredImage`)
      .send({ featuredImageId: null })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");
    assert.equal(clearFeaturedImage.statusCode, 403);
  });

  it("lets a post be unpublished under defcon", async () => {
    const { accessToken } = await createUser({
      email: "listener@test.com",
      canCreateArtists: false,
    });
    const listener = await createListener(accessToken);
    const published = await createPost(listener.id, { isDraft: false });
    const siteSettings = await getSiteSettings();
    await prisma.settings.update({
      where: { id: siteSettings.id },
      data: { defconLevel: 2 },
    });

    const response = await requestApp
      .put(`manage/posts/${published.id}/publish`)
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 200);
    const stored = await prisma.post.findUniqueOrThrow({
      where: { id: published.id },
    });
    assert.equal(stored.isDraft, true);
  });

  it("keeps listener posts open on an instance closed to new artists", async () => {
    const draftFor = async (email: string, type: "ARTIST" | "LISTENER") => {
      const { user, accessToken } = await createUser({
        email,
        canCreateArtists: false,
      });
      const profile = await createProfile(user.id, {
        urlSlug: email.split("@")[0],
        type,
      });
      const draft = await createPost(profile.id, { isDraft: true });
      return { draft, accessToken };
    };
    const artist = await draftFor("artist@test.com", "ARTIST");
    const listener = await draftFor("listener@test.com", "LISTENER");
    const siteSettings = await getSiteSettings();
    await prisma.settings.update({
      where: { id: siteSettings.id },
      data: { isClosedToPublicArtistSignup: true },
    });

    const publish = ({ draft, accessToken }: typeof artist) =>
      requestApp
        .put(`manage/posts/${draft.id}/publish`)
        .set("Cookie", [`jwt=${accessToken}`])
        .set("Accept", "application/json");

    assert.equal((await publish(artist)).statusCode, 403);
    assert.equal((await publish(listener)).statusCode, 200);
  });

  it("lets a manager without rights publish for an owner who has them", async () => {
    const { user: owner } = await createUser({ email: "owner@test.com" });
    const { user: manager, accessToken: managerToken } = await createUser({
      email: "manager@test.com",
      canCreateArtists: false,
    });
    const artist = await createProfile(owner.id, { urlSlug: "shared" });
    await prisma.profileManager.create({
      data: {
        profileId: artist.id,
        userId: manager.id,
        invitedById: owner.id,
        acceptedAt: new Date(),
      },
    });
    const draft = await createPost(artist.id, { isDraft: true });
    const siteSettings = await getSiteSettings();
    await prisma.settings.update({
      where: { id: siteSettings.id },
      data: { defconLevel: 2 },
    });

    const response = await requestApp
      .put(`manage/posts/${draft.id}/publish`)
      .set("Cookie", [`jwt=${managerToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 200);
  });

  it("refuses to attach releases to a listener follow tier", async () => {
    const { user, accessToken } = await createUser({
      email: "listener@test.com",
    });
    const listener = await createListener(accessToken);
    const tier = await followTierOf(listener.id);
    const artist = await createProfile(user.id, { urlSlug: "artist" });
    const release = await createTrackGroup(artist.id);

    const response = await requestApp
      .post(
        `manage/artists/${listener.id}/subscriptionTiers/${tier.id}/releases`
      )
      .send({ trackGroupId: release.id })
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 400);
    assert.equal(response.body.code, "profile_capability_missing");
  });

  it("finds an artist tier when the URL uses the profile slug", async () => {
    const { user, accessToken } = await createUser({
      email: "artist@test.com",
    });
    const artist = await createProfile(user.id, { urlSlug: "artist" });
    const tier = await createTier(artist.id, { name: "Gold", minAmount: 500 });

    const response = await requestApp
      .get(`manage/artists/artist/subscriptionTiers/${tier.id}`)
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.result.id, tier.id);
  });

  it("does not offer subscriber import on a listener profile", async () => {
    const { accessToken } = await createUser({
      email: "listener@test.com",
      trustLevel: 3,
    });
    const listener = await createListener(accessToken);

    const response = await requestApp
      .get(`manage/artists/${listener.id}`)
      .set("Cookie", [`jwt=${accessToken}`])
      .set("Accept", "application/json");

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.result.canImportSubscribers, false);
  });
});
