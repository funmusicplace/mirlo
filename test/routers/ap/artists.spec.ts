import assert from "node:assert";

import prisma from "@mirlo/prisma";
import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";

import { clearTables, createProfile, createUser } from "../../utils";
import { requestApp } from "../utils";

const getActor = (path: string) =>
  requestApp.get(path).set("Accept", "application/activity+json");

describe("ap actors", () => {
  beforeEach(async () => {
    try {
      await clearTables();
    } catch (e) {
      console.error(e);
    }
  });

  it("serves a profile without a stored identifier under its id", async () => {
    const { user } = await createUser({ email: "test@test.com" });
    const artist = await prisma.profile.create({
      data: {
        name: "Test artist",
        urlSlug: "test-artist",
        userId: user.id,
        activityPub: true,
        bio: "a test bio",
      },
    });

    const response = await getActor(`ap/profiles/${artist.id}`);

    assert.equal(response.headers["content-type"], "application/activity+json");
    assert.equal(response.status, 200);
    assert.equal(response.body.type, "Person");
    assert.equal(response.body.discoverable, true);
    assert(response.body.id.endsWith(`/v1/ap/profiles/${artist.id}`));
    assert.equal(response.body.preferredUsername, "test-artist");
    assert.equal(response.body.name, artist.name);
    assert.equal(response.body.summary, artist.bio);
    assert(
      response.body.followers.endsWith(`/v1/ap/profiles/${artist.id}/followers`)
    );
    assert(
      response.body.outbox.endsWith(`/v1/ap/profiles%2F${artist.id}/outbox`)
    );
    assert(response.body.publicKey.publicKeyPem);

    const bySlug = await getActor("ap/artists/test-artist");
    assert.equal(bySlug.status, 404);
  }).timeout(5000);

  it("keeps serving a profile with a stored identifier at its existing URL", async () => {
    const { user } = await createUser({ email: "test@test.com" });
    const artist = await createProfile(user.id, {
      urlSlug: "test-artist",
      apIdentifier: "artists/test-artist",
      activityPub: true,
    });

    const response = await getActor("ap/artists/test-artist");

    assert.equal(response.status, 200);
    assert(response.body.id.endsWith("/v1/ap/artists/test-artist"));
    assert(response.body.inbox.endsWith("/v1/ap/artists/test-artist/inbox"));
    assert(
      response.body.followers.endsWith("/v1/ap/artists/test-artist/followers")
    );
    assert.equal(response.body.publicKey.id, `${response.body.id}#main-key`);

    const byId = await getActor(`ap/profiles/${artist.id}`);
    assert.equal(byId.status, 404);
  }).timeout(5000);

  it("keeps the actor URL when the profile slug changes", async () => {
    const { user } = await createUser({ email: "test@test.com" });
    const artist = await createProfile(user.id, {
      urlSlug: "test-artist",
      apIdentifier: "artists/test-artist",
      activityPub: true,
    });
    await prisma.profile.update({
      where: { id: artist.id },
      data: { urlSlug: "test-artist-renamed" },
    });

    const response = await getActor("ap/artists/test-artist");

    assert.equal(response.status, 200);
    assert(response.body.id.endsWith("/v1/ap/artists/test-artist"));
    assert.equal(response.body.preferredUsername, "test-artist-renamed");
    assert(response.body.url.endsWith("/test-artist-renamed"));
  }).timeout(5000);

  it("serves a stored identifier with non-ASCII characters", async () => {
    const { user } = await createUser({ email: "test@test.com" });
    await createProfile(user.id, {
      urlSlug: "café",
      apIdentifier: "artists/café",
      activityPub: true,
    });

    const response = await getActor("ap/artists/caf%C3%A9");

    assert.equal(response.status, 200);
    assert(response.body.id.endsWith("/v1/ap/artists/caf%C3%A9"));
    assert(response.body.inbox.endsWith("/v1/ap/artists/caf%C3%A9/inbox"));
    assert(response.body.outbox.endsWith("/v1/ap/artists%2Fcaf%C3%A9/outbox"));

    const outbox = await getActor("ap/artists/caf%C3%A9/outbox");
    assert.equal(outbox.status, 200);
  }).timeout(5000);

  it("answers a case variant with the stored identifier and rejects aliases", async () => {
    const { user } = await createUser({ email: "test@test.com" });
    await createProfile(user.id, {
      urlSlug: "test-artist",
      apIdentifier: "artists/test-artist",
      activityPub: true,
    });
    const recent = await createProfile(user.id, { activityPub: true });

    const caseVariant = await getActor("ap/artists/Test-Artist");
    assert.equal(caseVariant.status, 200);
    assert(caseVariant.body.id.endsWith("/v1/ap/artists/test-artist"));

    for (const path of [
      "ap/artists/test_artist",
      `ap/profiles/0${recent.id}`,
    ]) {
      const response = await getActor(path);
      assert.equal(response.status, 404, path);
    }
  }).timeout(5000);

  it("answers the outbox at its unencoded URL for both kinds of identifier", async () => {
    const { user } = await createUser({ email: "test@test.com" });
    await createProfile(user.id, {
      urlSlug: "test-artist",
      apIdentifier: "artists/test-artist",
      activityPub: true,
    });
    const recent = await createProfile(user.id, { activityPub: true });

    for (const path of [
      "ap/artists/test-artist/outbox",
      "ap/artists%2Ftest-artist/outbox",
      `ap/profiles/${recent.id}/outbox`,
      `ap/profiles%2F${recent.id}/outbox`,
    ]) {
      const response = await getActor(path);
      assert.equal(response.status, 200, path);
      assert.equal(response.body.type, "OrderedCollection", path);
    }

    const page = await getActor("ap/artists/test-artist/outbox?cursor=0");
    assert.equal(page.status, 200);
    assert.equal(page.body.type, "OrderedCollectionPage");
  }).timeout(5000);
});
