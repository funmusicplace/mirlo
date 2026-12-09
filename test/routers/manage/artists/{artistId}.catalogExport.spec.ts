import assert from "node:assert";
import { Readable } from "node:stream";

import prisma from "@mirlo/prisma";
import * as dotenv from "dotenv";
dotenv.config();
import { afterEach, beforeEach, describe, it } from "mocha";
import sinon from "sinon";
import request from "supertest";

import { sendMailQueue } from "../../../../src/queues/send-mail-queue";
import {
  createBucketIfNotExists,
  getDownloadsBucket,
  uploadWrapper,
} from "../../../../src/utils/storage";
import {
  clearTables,
  createProfile,
  createTrackGroup,
  createUser,
} from "../../../utils";

const requestApp = request(`${process.env.API_DOMAIN}/v1/`);

const setup = async () => {
  const { user, accessToken } = await createUser({
    email: "artist@artist.com",
  });
  const profile = await createProfile(user.id);
  const trackGroup = await createTrackGroup(profile.id, { urlSlug: "one" });

  const { user: otherUser, accessToken: otherToken } = await createUser({
    email: "other@other.com",
  });
  const otherProfile = await createProfile(otherUser.id);
  const otherTrackGroup = await createTrackGroup(otherProfile.id, {
    urlSlug: "other",
  });

  return {
    accessToken,
    profile,
    trackGroup,
    otherToken,
    otherProfile,
    otherTrackGroup,
  };
};

describe("manage/artists/{artistId}/catalogExport", () => {
  beforeEach(async () => {
    await clearTables();
    await createBucketIfNotExists(getDownloadsBucket());
    sinon.stub(sendMailQueue, "add").resolves();
  });

  afterEach(() => {
    sinon.restore();
  });

  it("returns null before any export", async () => {
    const { accessToken, profile } = await setup();

    const response = await requestApp
      .get(`manage/artists/${profile.id}/catalogExport?format=flac`)
      .set("Cookie", [`jwt=${accessToken}`]);

    assert.equal(response.status, 200);
    assert.equal(response.body.result, null);
  });

  it("refuses a format that isn't lossless", async () => {
    const { accessToken, profile } = await setup();

    const response = await requestApp
      .post(`manage/artists/${profile.id}/catalogExport`)
      .send({ format: "320.mp3" })
      .set("Cookie", [`jwt=${accessToken}`]);

    assert.equal(response.status, 400);
  });

  it("prepares the export and lists its releases", async () => {
    const { accessToken, profile, trackGroup } = await setup();

    const response = await requestApp
      .post(`manage/artists/${profile.id}/catalogExport`)
      .send({ format: "flac" })
      .set("Cookie", [`jwt=${accessToken}`]);

    assert.equal(response.status, 200);
    assert.deepEqual(
      response.body.result.releases.map(
        (release: { trackGroupId: number; status: string }) => [
          release.trackGroupId,
          release.status,
        ]
      ),
      [[trackGroup.id, "QUEUED"]]
    );
    assert.equal(response.body.result.linkPaymentsToInstance, false);
  });

  it("remembers whether paid releases link back to the instance", async () => {
    const { accessToken, profile } = await setup();

    const response = await requestApp
      .post(`manage/artists/${profile.id}/catalogExport`)
      .send({
        format: "flac",
        asFaircampSite: true,
        linkPaymentsToInstance: true,
      })
      .set("Cookie", [`jwt=${accessToken}`]);

    assert.equal(response.status, 200);
    assert.equal(response.body.result.asFaircampSite, true);
    assert.equal(response.body.result.linkPaymentsToInstance, true);
  });

  it("always keeps the profile in a Faircamp site", async () => {
    const { accessToken, profile } = await setup();

    const response = await requestApp
      .post(`manage/artists/${profile.id}/catalogExport`)
      .send({ format: "flac", asFaircampSite: true, includeProfile: false })
      .set("Cookie", [`jwt=${accessToken}`]);

    assert.equal(response.status, 200);
    assert.equal(response.body.result.includeProfile, true);
  });

  it("only links payments back for a Faircamp site", async () => {
    const { accessToken, profile } = await setup();

    const response = await requestApp
      .post(`manage/artists/${profile.id}/catalogExport`)
      .send({ format: "flac", linkPaymentsToInstance: true })
      .set("Cookie", [`jwt=${accessToken}`]);

    assert.equal(response.status, 200);
    assert.equal(response.body.result.asFaircampSite, false);
    assert.equal(response.body.result.linkPaymentsToInstance, false);
  });

  it("only prepares a Faircamp site in FLAC", async () => {
    const { accessToken, profile } = await setup();

    for (const format of ["alac", "wav"]) {
      const response = await requestApp
        .post(`manage/artists/${profile.id}/catalogExport`)
        .send({ format, asFaircampSite: true })
        .set("Cookie", [`jwt=${accessToken}`]);

      assert.equal(response.status, 400, format);
    }
  });

  it("refuses a profile with no audio to export, without starting an export", async () => {
    const { user, accessToken } = await createUser({
      email: "silent@silent.com",
    });
    const profile = await createProfile(user.id);
    await createTrackGroup(profile.id, { urlSlug: "silent", tracks: [] });

    const response = await requestApp
      .post(`manage/artists/${profile.id}/catalogExport`)
      .send({ format: "flac" })
      .set("Cookie", [`jwt=${accessToken}`]);

    assert.equal(response.status, 400);
    assert.equal(
      await prisma.catalogExport.count({ where: { profileId: profile.id } }),
      0
    );
  });

  it("refuses someone who can't manage the profile", async () => {
    const { otherToken, profile } = await setup();

    const response = await requestApp
      .post(`manage/artists/${profile.id}/catalogExport`)
      .send({ format: "flac" })
      .set("Cookie", [`jwt=${otherToken}`]);

    assert.equal(response.status, 404);
  });

  describe("download", () => {
    it("answers 404 while no archive is ready", async () => {
      const { accessToken, profile } = await setup();

      const response = await requestApp
        .get(`manage/artists/${profile.id}/catalogExport/download?format=flac`)
        .set("Cookie", [`jwt=${accessToken}`]);

      assert.equal(response.status, 404);
    });

    it("hands a link to a ready archive, only to people managing the profile", async () => {
      const { accessToken, otherToken, profile } = await setup();
      const archiveKey = `catalogexport/test/${profile.id}.zip`;
      await uploadWrapper(
        getDownloadsBucket(),
        archiveKey,
        Readable.from([Buffer.from("zip")])
      );
      await prisma.catalogExport.create({
        data: {
          profileId: profile.id,
          format: "flac",
          state: "READY",
          archiveKey,
          archiveSize: BigInt(3),
          archiveExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
        },
      });

      const response = await requestApp
        .get(`manage/artists/${profile.id}/catalogExport/download?format=flac`)
        .set("Cookie", [`jwt=${accessToken}`]);
      assert.equal(response.status, 200);
      assert.ok(
        response.body.result?.url ||
          response.headers["content-type"] === "application/zip"
      );

      const refused = await requestApp
        .get(`manage/artists/${profile.id}/catalogExport/download?format=flac`)
        .set("Cookie", [`jwt=${otherToken}`]);
      assert.equal(refused.status, 404);
    });
  });
});
