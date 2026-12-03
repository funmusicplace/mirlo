import assert from "node:assert";
import { Readable } from "node:stream";

import prisma from "@mirlo/prisma";
import * as dotenv from "dotenv";
dotenv.config();
import { beforeEach, describe, it } from "mocha";

import {
  clearTrackDownloads,
  clearTrackGroupDownloads,
  getFreshZip,
  zipMetadata,
} from "../../src/utils/downloadCache";
import {
  createBucketIfNotExists,
  getDownloadsBucket,
  uploadZip,
} from "../../src/utils/storage";
import {
  clearTables,
  createProfile,
  createTrack,
  createTrackGroup,
  createUser,
  currentZipTarget,
} from "../utils";

const fakeZip = () => Readable.from([Buffer.from("not really a zip")]);

const setup = async () => {
  const { user } = await createUser({ email: "artist@artist.com" });
  const profile = await createProfile(user.id);
  const trackGroup = await createTrackGroup(profile.id, { urlSlug: "one" });
  const track = await createTrack(trackGroup.id);
  const otherTrackGroup = await createTrackGroup(profile.id, {
    urlSlug: "two",
  });

  await uploadZip(
    await currentZipTarget("trackGroup", trackGroup.id),
    "flac",
    fakeZip(),
    zipMetadata(1)
  );
  await uploadZip(await currentZipTarget("track", track.id), "flac", fakeZip());
  await uploadZip(
    await currentZipTarget("trackGroup", otherTrackGroup.id),
    "flac",
    fakeZip()
  );

  return { trackGroup, track, otherTrackGroup };
};

const versionOf = async (trackGroupId: number) =>
  (
    await prisma.trackGroup.findFirstOrThrow({
      where: { id: trackGroupId },
      select: { downloadVersion: true },
    })
  ).downloadVersion;

describe("downloadCache", () => {
  beforeEach(async () => {
    await clearTables();
    await createBucketIfNotExists(getDownloadsBucket());
  });

  it("finds a zip of the current version with its missing track count", async () => {
    const { trackGroup } = await setup();

    assert.deepEqual(
      await getFreshZip(
        await currentZipTarget("trackGroup", trackGroup.id),
        "flac"
      ),
      { missingTrackCount: 1 }
    );
  });

  it("clearTrackGroupDownloads outdates the release and its track zips only", async () => {
    const { trackGroup, track, otherTrackGroup } = await setup();

    await clearTrackGroupDownloads(trackGroup.id);

    assert.equal(await versionOf(trackGroup.id), 1);
    assert.equal(
      await getFreshZip(
        await currentZipTarget("trackGroup", trackGroup.id),
        "flac"
      ),
      null
    );
    assert.equal(
      await getFreshZip(await currentZipTarget("track", track.id), "flac"),
      null
    );
    assert.notEqual(
      await getFreshZip(
        await currentZipTarget("trackGroup", otherTrackGroup.id),
        "flac"
      ),
      null
    );
  });

  it("clearTrackDownloads outdates the track's release", async () => {
    const { trackGroup, track, otherTrackGroup } = await setup();

    await clearTrackDownloads(track.id);

    assert.equal(await versionOf(trackGroup.id), 1);
    assert.equal(await versionOf(otherTrackGroup.id), 0);
  });
});
