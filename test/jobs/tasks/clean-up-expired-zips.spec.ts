import assert from "node:assert";
import { Readable } from "node:stream";

import prisma from "@mirlo/prisma";
import * as dotenv from "dotenv";
dotenv.config();
import { beforeEach, describe, it } from "mocha";

import cleanUpExpiredZips from "../../../src/jobs/tasks/clean-up-expired-zips";
import { clearTrackGroupDownloads } from "../../../src/utils/downloadCache";
import {
  createBucketIfNotExists,
  getDownloadsBucket,
  removeAllZips,
  statFile,
  statZip,
  uploadWrapper,
  uploadZip,
} from "../../../src/utils/storage";
import {
  clearTables,
  createProfile,
  createTrack,
  createTrackGroup,
  createUser,
  currentZipTarget,
} from "../../utils";

const DAY_MS = 24 * 60 * 60 * 1000;
const fakeZip = () => Readable.from([Buffer.from("zip")]);

const setup = async () => {
  const { user } = await createUser({ email: "artist@artist.com" });
  const profile = await createProfile(user.id);
  const unused = await createTrackGroup(profile.id, { urlSlug: "unused" });
  const popular = await createTrackGroup(profile.id, { urlSlug: "popular" });
  const track = await createTrack(unused.id);
  return { unused, popular, track };
};

describe("clean-up-expired-zips", () => {
  beforeEach(async () => {
    await clearTables();
    await createBucketIfNotExists(getDownloadsBucket());
    await removeAllZips("trackGroup");
    await removeAllZips("track");
  });

  it("removes zips older than 30 days unless the release was downloaded since", async () => {
    const { unused, popular, track } = await setup();
    const unusedTarget = await currentZipTarget("trackGroup", unused.id);
    const popularTarget = await currentZipTarget("trackGroup", popular.id);
    const trackTarget = await currentZipTarget("track", track.id);
    await uploadZip(unusedTarget, "flac", fakeZip());
    await uploadZip(popularTarget, "flac", fakeZip());
    await uploadZip(trackTarget, "flac", fakeZip());

    const now = Date.now() + 31 * DAY_MS;
    await prisma.trackGroupDownload.create({
      data: { trackGroupId: popular.id, createdAt: new Date(now - DAY_MS) },
    });
    await cleanUpExpiredZips(new Date(now));

    assert.equal(await statZip(unusedTarget, "flac"), undefined);
    assert.equal(await statZip(trackTarget, "flac"), undefined);
    assert.ok(await statZip(popularTarget, "flac"));
  });

  it("removes outdated versions and legacy zips right away, and keeps recent ones", async () => {
    const { unused, popular } = await setup();
    const outdated = await currentZipTarget("trackGroup", unused.id);
    await uploadZip(outdated, "flac", fakeZip());
    await clearTrackGroupDownloads(unused.id);
    const recent = await currentZipTarget("trackGroup", popular.id);
    await uploadZip(recent, "flac", fakeZip());
    const legacyKey = `trackgroup/${popular.id}/flac.zip`;
    await uploadWrapper(getDownloadsBucket(), legacyKey, fakeZip());

    await cleanUpExpiredZips();

    assert.equal(await statZip(outdated, "flac"), undefined);
    assert.equal(await statFile(getDownloadsBucket(), legacyKey), undefined);
    assert.ok(await statZip(recent, "flac"));
  });
});
