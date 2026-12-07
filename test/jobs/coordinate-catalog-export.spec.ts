import assert from "node:assert";
import { randomBytes } from "node:crypto";
import { PassThrough, Readable } from "node:stream";

import prisma from "@mirlo/prisma";
import archiver from "archiver";
import * as dotenv from "dotenv";
dotenv.config();
import { afterEach, beforeEach, describe, it } from "mocha";
import sinon from "sinon";

import coordinateCatalogExport from "../../src/jobs/coordinate-catalog-export";
import generateAlbumJob from "../../src/jobs/generate-album";
import { generateAlbumQueue, zipJobId } from "../../src/queues/album-queue";
import {
  catalogExportQueue,
  CoordinateCatalogExportData,
} from "../../src/queues/catalog-export-queue";
import { sendMailQueue } from "../../src/queues/send-mail-queue";
import { prepareCatalogExport } from "../../src/utils/catalogExport";
import { clearTrackGroupDownloads } from "../../src/utils/downloadCache";
import {
  createBucketIfNotExists,
  forEachArchivePage,
  getAudioBucket,
  getBufferFromStorage,
  getDownloadsBucket,
  uploadZip,
} from "../../src/utils/storage";
import {
  clearTables,
  createPost,
  createProfile,
  createTrack,
  createTrackGroup,
  createUser,
  currentZipTarget,
  mockJob,
  seedTrackAudio,
} from "../utils";
import { unzip } from "../zip";

const buildBigZip = (content: Buffer) => {
  const archive = archiver("zip", { store: true });
  const output = new PassThrough();
  archive.pipe(output);
  archive.append(Readable.from([content]), { name: "Big - Release/big.bin" });
  archive.finalize();
  return output;
};

const tick = (data: CoordinateCatalogExportData) =>
  coordinateCatalogExport(
    mockJob(data) as Parameters<typeof coordinateCatalogExport>[0]
  );

const firstTick = async () => {
  const [job] = await catalogExportQueue.getJobs(["waiting", "delayed"]);
  assert.ok(job, "a coordinator tick should be queued");
  return job.data as CoordinateCatalogExportData;
};

const setup = async () => {
  const { user } = await createUser({ email: "artist@artist.com" });
  const profile = await createProfile(user.id);
  const small = await createTrackGroup(profile.id, {
    urlSlug: "small",
    title: "Small",
    tracks: [],
  });
  const track = await createTrack(small.id, { title: "Song", order: 1 });
  await seedTrackAudio(track.id);
  const big = await createTrackGroup(profile.id, {
    urlSlug: "big",
    title: "Big",
  });
  const bigContent = randomBytes(6 * 1024 * 1024);
  await uploadZip(
    await currentZipTarget("trackGroup", big.id),
    "flac",
    buildBigZip(bigContent)
  );

  await prepareCatalogExport({
    profileId: profile.id,
    format: "flac",
    userId: user.id,
    asFaircampSite: true,
    linkPaymentsToInstance: false,
  });

  return { user, profile, small, big, bigContent };
};

const buildQueuedZip = async (trackGroupId: number) => {
  const target = await currentZipTarget("trackGroup", trackGroupId);
  await generateAlbumJob(
    mockJob({ target, format: "flac", requestedByUserIds: [] })
  );
  await generateAlbumQueue.remove(zipJobId(target, "flac"));
};

const readyArchive = async (profileId: number) => {
  const catalogExport = await prisma.catalogExport.findFirstOrThrow({
    where: { profileId },
  });
  assert.equal(catalogExport.state, "READY");
  const { buffer } = await getBufferFromStorage(
    getDownloadsBucket(),
    catalogExport.archiveKey!
  );
  return unzip(buffer!);
};

describe("coordinate-catalog-export job", () => {
  let mail: sinon.SinonStub;

  beforeEach(async () => {
    await clearTables();
    await catalogExportQueue.obliterate({ force: true });
    await createBucketIfNotExists(getAudioBucket());
    await createBucketIfNotExists(getDownloadsBucket());
    mail = sinon.stub(sendMailQueue, "add").resolves();
  });

  afterEach(() => {
    sinon.restore();
  });

  it("builds what is missing, then joins every release into one archive", async function () {
    this.timeout(60_000);
    const { user, profile, small, bigContent } = await setup();
    const data = await firstTick();

    assert.deepEqual(await tick(data), { waiting: 1 });
    const smallJob = await generateAlbumQueue.getJob(
      zipJobId(await currentZipTarget("trackGroup", small.id), "flac")
    );
    assert.equal(smallJob?.opts.priority, 10);

    await buildQueuedZip(small.id);
    await tick({ ...data, tick: 1 });

    const catalogExport = await prisma.catalogExport.findFirstOrThrow({
      where: { profileId: profile.id },
    });
    assert.equal(catalogExport.state, "READY");
    assert.ok(catalogExport.archiveKey);

    const { buffer } = await getBufferFromStorage(
      getDownloadsBucket(),
      catalogExport.archiveKey
    );
    assert.ok(buffer);
    assert.equal(BigInt(buffer.length), catalogExport.archiveSize);
    const zip = await unzip(buffer);
    const names = [...zip.keys()];
    assert.ok(names.some((name) => name.endsWith(" - Small/1-Song.flac")));
    assert.ok(zip.get("Big - Release/big.bin")?.equals(bigContent));
    const bigManifest = String(zip.get("Big - Release/multitrack.eno"));
    assert.match(bigManifest, /^title: Big$/m);
    const smallFolder = names
      .find((name) => name.endsWith(" - Small/1-Song.flac"))
      ?.split("/")[0];
    assert.ok(zip.has(`${smallFolder}/multitrack.eno`));
    assert.ok(zip.has("Test artist/artist.eno"));
    assert.ok(zip.has("site.eno"));
    const exported = JSON.parse(String(zip.get("mirlo.json")));
    assert.equal(exported.profile.name, profile.name);
    assert.deepEqual(
      exported.releases.map((release: { folder: string }) => release.folder),
      [smallFolder, "Big - Release"]
    );

    const readyMail = mail
      .getCalls()
      .find((call) => call.args[1]?.template === "catalog-export-ready");
    assert.equal(readyMail?.args[1].message.to, user.email);
  });

  it("adds the posts to the archive without keeping their zip around", async function () {
    this.timeout(60_000);
    const { profile, small } = await setup();
    await createPost(profile.id, {
      title: "Back in the studio",
      urlSlug: "back-in-the-studio",
      isDraft: false,
      publishedAt: new Date("2025-06-10T10:00:00.000Z"),
      content: "<p>New songs soon</p>",
    });
    const data = await firstTick();
    await tick(data);
    await buildQueuedZip(small.id);
    await tick({ ...data, tick: 1 });

    const zip = await readyArchive(profile.id);
    const page = zip
      .get("posts/2025-06-10 Back in the studio/index.md")
      ?.toString();
    assert.ok(page?.includes("New songs soon"));
    const exported = JSON.parse(String(zip.get("mirlo.json")));
    assert.equal(exported.posts[0].title, "Back in the studio");

    const stored: string[] = [];
    await forEachArchivePage(async (archives) => {
      stored.push(...archives.map((archive) => archive.key));
    });
    assert.deepEqual(
      stored.filter((key) => key.includes("/posts-")),
      [],
      "the posts zip is removed once the archive is assembled"
    );
  });

  it("leaves the posts out when they were not asked for", async function () {
    this.timeout(60_000);
    const { user, profile, small } = await setup();
    await createPost(profile.id, {
      title: "Back in the studio",
      urlSlug: "back-in-the-studio",
      isDraft: false,
    });
    await catalogExportQueue.drain();
    await prepareCatalogExport({
      profileId: profile.id,
      format: "flac",
      userId: user.id,
      asFaircampSite: false,
      linkPaymentsToInstance: false,
      includePosts: false,
    });
    const data = await firstTick();
    await tick(data);
    await buildQueuedZip(small.id);
    await tick({ ...data, tick: 1 });

    const zip = await readyArchive(profile.id);
    assert.ok(![...zip.keys()].some((name) => name.startsWith("posts/")));
    const exported = JSON.parse(String(zip.get("mirlo.json")));
    assert.equal(exported.posts, undefined);
  });

  it("sends a release that changed before assembly back to preparation", async function () {
    this.timeout(60_000);
    const { profile, small, big } = await setup();
    const data = await firstTick();
    await tick(data);
    await buildQueuedZip(small.id);
    await prisma.catalogExportRelease.updateMany({
      where: { trackGroupId: small.id },
      data: { status: "READY", version: 0 },
    });
    await clearTrackGroupDownloads(big.id);

    const result = await tick({ ...data, tick: 1 });

    assert.deepEqual(result, { reopened: 1 });
    const catalogExport = await prisma.catalogExport.findFirstOrThrow({
      where: { profileId: profile.id },
      include: { releases: { where: { trackGroupId: big.id } } },
    });
    assert.equal(catalogExport.state, "PREPARING");
    assert.equal(catalogExport.releases[0].status, "QUEUED");
  });

  it("ignores a tick from an earlier preparation", async function () {
    this.timeout(60_000);
    const { user, profile } = await setup();
    const data = await firstTick();
    await prepareCatalogExport({
      profileId: profile.id,
      format: "flac",
      userId: user.id,
      asFaircampSite: false,
      linkPaymentsToInstance: false,
    });

    assert.deepEqual(await tick(data), { stale: true });
  });
});
