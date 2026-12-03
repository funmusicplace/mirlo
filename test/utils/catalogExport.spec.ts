import assert from "node:assert";

import prisma from "@mirlo/prisma";
import * as dotenv from "dotenv";
dotenv.config();
import { beforeEach, describe, it } from "mocha";

import { catalogExportQueue } from "../../src/queues/catalog-export-queue";
import {
  getCatalogExport,
  prepareCatalogExport,
} from "../../src/utils/catalogExport";
import { clearTrackGroupDownloads } from "../../src/utils/downloadCache";
import {
  clearTables,
  createProfile,
  createTrack,
  createTrackGroup,
  createUser,
} from "../utils";

const setup = async () => {
  const { user } = await createUser({ email: "artist@artist.com" });
  const profile = await createProfile(user.id);
  const published = await createTrackGroup(profile.id, { urlSlug: "one" });
  const draft = await createTrackGroup(profile.id, {
    urlSlug: "draft",
    publishedAt: null,
  });
  const silent = await createTrackGroup(profile.id, {
    urlSlug: "silent",
    tracks: [],
  });
  const songDrafts = await createTrackGroup(profile.id, {
    urlSlug: "song-drafts",
    isHiddenTrackGroupForSongDrafts: true,
  });
  await createTrack(songDrafts.id);

  const { user: otherUser } = await createUser({ email: "other@other.com" });
  const otherProfile = await createProfile(otherUser.id);
  await createTrackGroup(otherProfile.id, { urlSlug: "other" });

  return { user, profile, published, draft, silent, songDrafts };
};

describe("utils/catalogExport", () => {
  beforeEach(async () => {
    await clearTables();
    await catalogExportQueue.obliterate({ force: true });
  });

  it("lists every release of the profile, drafts included, and starts one coordinator", async () => {
    const { user, profile, published, draft, silent, songDrafts } =
      await setup();

    await prepareCatalogExport({
      profileId: profile.id,
      format: "flac",
      userId: user.id,
      asFaircampSite: false,
      linkPaymentsToInstance: false,
    });
    await prepareCatalogExport({
      profileId: profile.id,
      format: "flac",
      userId: user.id,
      asFaircampSite: false,
      linkPaymentsToInstance: false,
    });

    const catalogExport = await prisma.catalogExport.findFirstOrThrow({
      where: { profileId: profile.id },
      include: { releases: true },
    });
    const rows = Object.fromEntries(
      catalogExport.releases.map((row) => [row.trackGroupId, row])
    );
    assert.equal(catalogExport.state, "PREPARING");
    assert.deepEqual(
      Object.keys(rows).map(Number).sort(),
      [published.id, draft.id, silent.id].sort()
    );
    assert.equal(rows[published.id].status, "QUEUED");
    assert.equal(rows[draft.id].status, "QUEUED");
    assert.equal(rows[silent.id].status, "NO_AUDIO");
    assert.equal(rows[songDrafts.id], undefined);
    assert.ok(
      catalogExport.releases.every(
        (row) =>
          row.runRequestedAt.getTime() === catalogExport.requestedAt.getTime()
      )
    );

    const ticks = await catalogExportQueue.getJobs(["waiting", "delayed"]);
    assert.equal(ticks.length, 2);
    assert.ok(
      ticks.some(
        (tick) =>
          tick.id ===
          `${catalogExport.id}-${catalogExport.requestedAt.getTime()}-0`
      )
    );
  });

  it("shows a ready release as outdated once it changed", async () => {
    const { user, profile, published } = await setup();
    await prepareCatalogExport({
      profileId: profile.id,
      format: "flac",
      userId: user.id,
      asFaircampSite: false,
      linkPaymentsToInstance: false,
    });
    await prisma.catalogExportRelease.updateMany({
      where: { trackGroupId: published.id },
      data: { status: "READY", version: 0 },
    });

    await clearTrackGroupDownloads(published.id);

    const result = await getCatalogExport(profile.id, "flac");
    assert.equal(
      result?.releases.find((r) => r.trackGroupId === published.id)?.status,
      "OUTDATED"
    );
  });
});
