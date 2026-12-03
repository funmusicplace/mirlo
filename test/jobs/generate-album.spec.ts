import assert from "node:assert";
import { promises as fsPromises } from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";

import prisma from "@mirlo/prisma";
import * as dotenv from "dotenv";
dotenv.config();
import JSZip from "jszip";
import { afterEach, beforeEach, describe, it } from "mocha";
import sharp from "sharp";
import sinon from "sinon";

import generateAlbumJob from "../../src/jobs/generate-album";
import { sendMailQueue } from "../../src/queues/send-mail-queue";
import { clearTrackGroupDownloads } from "../../src/utils/downloadCache";
import {
  createBucketIfNotExists,
  getAudioBucket,
  getBufferFromStorage,
  getDownloadsBucket,
  getImagesBucket,
  statZip,
  uploadAudioHlsFile,
  uploadWrapper,
  ZipTarget,
} from "../../src/utils/storage";
import { probeAudio } from "../../src/utils/tracks";
import {
  clearTables,
  createProfile,
  createTrack,
  createTrackGroup,
  createUser,
  currentZipTarget,
  mockJob,
  seedTrackAudio,
} from "../utils";

const create24BitWavBuffer = (sampleCount = 4000) => {
  const channels = 2;
  const blockAlign = channels * 3;
  const dataSize = sampleCount * blockAlign;
  const wav = Buffer.alloc(44 + dataSize);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + dataSize, 4);
  wav.write("WAVE", 8);
  wav.write("fmt ", 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(channels, 22);
  wav.writeUInt32LE(44100, 24);
  wav.writeUInt32LE(44100 * blockAlign, 28);
  wav.writeUInt16LE(blockAlign, 32);
  wav.writeUInt16LE(24, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(dataSize, 40);
  return wav;
};

const releaseWithTracks = async (
  count: number,
  release: { title?: string; urlSlug?: string; profileId?: number } = {}
) => {
  const { user } = release.profileId
    ? { user: undefined }
    : await createUser({ email: "artist@artist.com" });
  const profileId = release.profileId ?? (await createProfile(user!.id)).id;
  const trackGroup = await createTrackGroup(profileId, {
    tracks: [],
    title: release.title ?? "Album",
    urlSlug: release.urlSlug ?? "album",
  });
  const tracks = [];
  for (let order = 1; order <= count; order += 1) {
    tracks.push(
      await createTrack(trackGroup.id, { title: `Track ${order}`, order })
    );
  }
  return { user, profileId, trackGroup, tracks };
};

const readZip = async (target: ZipTarget, format: string) => {
  const { buffer } = await getBufferFromStorage(
    getDownloadsBucket(),
    `${target.type === "track" ? "track" : "trackgroup"}/${target.id}/${format}-v${target.version}.zip`
  );
  assert.ok(buffer, "the zip should be stored");
  return JSZip.loadAsync(buffer);
};

const audioEntries = (zip: JSZip) =>
  Object.keys(zip.files).filter(
    (name) => !zip.files[name].dir && !/\/cover\.(jpg|webp)$/.test(name)
  );

const job = (target: ZipTarget, format: string) =>
  mockJob({ target, format, requestedByUserIds: [] });

describe("generate-album job", () => {
  let mail: sinon.SinonStub;
  let tempDir: string | undefined;

  beforeEach(async () => {
    await clearTables();
    await createBucketIfNotExists(getAudioBucket());
    await createBucketIfNotExists(getDownloadsBucket());
    mail = sinon.stub(sendMailQueue, "add").resolves();
  });

  afterEach(async () => {
    sinon.restore();
    if (tempDir) {
      await fsPromises.rm(tempDir, { recursive: true, force: true });
      tempDir = undefined;
    }
  });

  it("stores the release zip under its version, with every file in the release folder", async function () {
    this.timeout(30_000);
    const { trackGroup, tracks } = await releaseWithTracks(2, {
      title: "My Album",
    });
    for (const track of tracks) {
      await seedTrackAudio(track.id);
    }
    const target = await currentZipTarget("trackGroup", trackGroup.id);

    await generateAlbumJob(job(target, "flac"));

    const stat = await statZip(target, "flac");
    assert.equal(stat?.Metadata?.["missing-tracks"], "0");
    const entries = audioEntries(await readZip(target, "flac"));
    assert.equal(entries.length, 2);
    const folders = new Set(entries.map((name) => name.split("/")[0]));
    assert.equal(folders.size, 1);
    assert.ok([...folders][0].endsWith(" - My Album"));
  });

  for (const [title, ending] of [
    ["Spaced out  ", " - Spaced out"],
    ["", " - Untitled"],
  ]) {
    it(`never ends the release folder with a space for the title ${JSON.stringify(title)}`, async function () {
      this.timeout(30_000);
      const { trackGroup, tracks } = await releaseWithTracks(1, { title });
      await seedTrackAudio(tracks[0].id);
      const target = await currentZipTarget("trackGroup", trackGroup.id);

      await generateAlbumJob(job(target, "flac"));

      const [entry] = audioEntries(await readZip(target, "flac"));
      assert.ok(entry.split("/")[0].endsWith(ending), entry);
    });
  }

  it("adds the release slug to the folder when another release has the same name", async function () {
    this.timeout(30_000);
    const first = await releaseWithTracks(1, {
      title: "Same",
      urlSlug: "same-one",
    });
    const second = await releaseWithTracks(1, {
      title: "Same",
      urlSlug: "same-two",
      profileId: first.profileId,
    });
    await seedTrackAudio(second.tracks[0].id);
    const target = await currentZipTarget("trackGroup", second.trackGroup.id);

    await generateAlbumJob(job(target, "flac"));

    const [entry] = audioEntries(await readZip(target, "flac"));
    assert.ok(entry.split("/")[0].endsWith(" - Same (same-two)"));
  });

  it("numbers tracks whose file names collide before their extension", async function () {
    this.timeout(30_000);
    const { trackGroup, tracks } = await releaseWithTracks(2);
    await prisma.track.updateMany({
      where: { trackGroupId: trackGroup.id },
      data: { title: "Intro", order: 1 },
    });
    await prisma.track.update({
      where: { id: tracks[1].id },
      data: { title: "intro" },
    });
    for (const track of tracks) {
      await seedTrackAudio(track.id);
    }
    const target = await currentZipTarget("trackGroup", trackGroup.id);

    await generateAlbumJob(job(target, "flac"));

    const names = audioEntries(await readZip(target, "flac"))
      .map((entry) => entry.split("/").pop())
      .sort();
    assert.deepEqual(names, ["1-Intro.flac", "1-intro (2).flac"]);
  });

  it("builds nothing for a version the release has moved past", async function () {
    this.timeout(30_000);
    const { trackGroup, tracks } = await releaseWithTracks(1);
    await seedTrackAudio(tracks[0].id);
    const target = await currentZipTarget("trackGroup", trackGroup.id);
    await clearTrackGroupDownloads(trackGroup.id);

    const result = await generateAlbumJob(job(target, "flac"));

    assert.deepEqual(result, { outdated: true });
    assert.equal(await statZip(target, "flac"), undefined);
  });

  it("leaves a missing original out and tells the owner once", async function () {
    this.timeout(30_000);
    const { user, trackGroup, tracks } = await releaseWithTracks(2);
    await seedTrackAudio(tracks[0].id);
    await prisma.trackAudio.update({
      where: { trackId: tracks[1].id },
      data: { fileExtension: "wav" },
    });
    const target = await currentZipTarget("trackGroup", trackGroup.id);

    await generateAlbumJob(job(target, "flac"));

    const entries = audioEntries(await readZip(target, "flac"));
    assert.equal(entries.length, 1);
    assert.ok(entries[0].includes("Track 1"));
    const stat = await statZip(target, "flac");
    assert.equal(stat?.Metadata?.["missing-tracks"], "1");

    await generateAlbumJob(job(target, "wav"));

    const missingMails = mail
      .getCalls()
      .filter((call) => call.args[1]?.template === "missing-track-audio");
    assert.equal(missingMails.length, 1);
    assert.equal(missingMails[0].args[1].message.to, user!.email);
    assert.equal(missingMails[0].args[1].locals.trackTitle, "Track 2");
  });

  it("fails when no original of the release can be found", async function () {
    this.timeout(30_000);
    const { trackGroup, tracks } = await releaseWithTracks(1);
    await prisma.trackAudio.update({
      where: { trackId: tracks[0].id },
      data: { fileExtension: "wav" },
    });
    const target = await currentZipTarget("trackGroup", trackGroup.id);

    await assert.rejects(generateAlbumJob(job(target, "flac")));
    assert.equal(await statZip(target, "flac"), undefined);
    assert.equal(mail.called, false);
  });

  it("keeps the 24 bits of a wav original in wav downloads", async function () {
    this.timeout(30_000);
    const { trackGroup, tracks } = await releaseWithTracks(1);
    const audio = await prisma.trackAudio.update({
      where: { trackId: tracks[0].id },
      data: { fileExtension: "wav" },
    });
    await uploadAudioHlsFile(
      audio.id,
      "original.wav",
      Readable.from(create24BitWavBuffer())
    );
    const target = await currentZipTarget("trackGroup", trackGroup.id);

    await generateAlbumJob(job(target, "wav"));

    const zip = await readZip(target, "wav");
    const [entry] = audioEntries(zip);
    tempDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), "mirlo-zip-"));
    const extracted = path.join(tempDir, "track.wav");
    await fsPromises.writeFile(
      extracted,
      await zip.files[entry].async("nodebuffer")
    );
    assert.equal((await probeAudio(extracted)).codec, "pcm_s24le");
  });

  describe("artwork", () => {
    const artwork = async (width: number) => {
      const image = await prisma.image.create({
        data: { url: [], dimensions: "artwork", keyPrefix: "artwork-test" },
      });
      const square = sharp({
        create: { width, height: width, channels: 3, background: "#123456" },
      });
      for (const ext of ["jpg", "webp"] as const) {
        await uploadWrapper(
          getImagesBucket(),
          `artwork-test/${image.id}-x1500.${ext}`,
          await square
            .clone()
            .toFormat(ext === "jpg" ? "jpeg" : ext)
            .toBuffer()
        );
      }
      return image;
    };

    const width = async (buffer: Buffer) =>
      (await sharp(buffer).metadata()).width;

    const pictureWidth = async (buffer: Buffer) => {
      const { parseBuffer } = await import("music-metadata");
      const { common } = await parseBuffer(buffer, "audio/flac");
      const [picture] = common.picture ?? [];
      assert.ok(picture, "expected embedded artwork");
      return width(Buffer.from(picture.data));
    };

    const entry = (zip: JSZip, name: string) =>
      zip.file(new RegExp(name))[0].async("nodebuffer");

    const releaseWithArtwork = async () => {
      await createBucketIfNotExists(getImagesBucket());
      const { trackGroup, tracks } = await releaseWithTracks(2);
      const cover = await artwork(8);
      const trackImage = await artwork(16);
      await prisma.trackGroup.update({
        where: { id: trackGroup.id },
        data: { cover: { connect: { id: cover.id } } },
      });
      await prisma.track.update({
        where: { id: tracks[0].id },
        data: { imageId: trackImage.id },
      });
      for (const track of tracks) {
        await seedTrackAudio(track.id);
      }
      return { trackGroup, tracks };
    };

    it("embeds a track's own image, else the release cover", async function () {
      this.timeout(30_000);
      const { trackGroup } = await releaseWithArtwork();
      const target = await currentZipTarget("trackGroup", trackGroup.id);

      await generateAlbumJob(job(target, "flac"));

      const zip = await readZip(target, "flac");
      assert.equal(await pictureWidth(await entry(zip, "Track 1")), 16);
      assert.equal(await pictureWidth(await entry(zip, "Track 2")), 8);
      assert.equal(await width(await entry(zip, "cover.jpg")), 8);
      assert.deepEqual(
        Object.keys(zip.files)
          .filter((name) => !zip.files[name].dir && !name.endsWith(".flac"))
          .map((name) => name.split("/").pop())
          .sort(),
        ["cover.jpg", "cover.webp"]
      );
    });

    it("uses the track's own image as the cover of a single track download", async function () {
      this.timeout(30_000);
      const { tracks } = await releaseWithArtwork();
      const target = await currentZipTarget("track", tracks[0].id);

      await generateAlbumJob(job(target, "flac"));

      const zip = await readZip(target, "flac");
      assert.equal(await pictureWidth(await entry(zip, "Track 1")), 16);
      assert.equal(await width(await entry(zip, "cover.jpg")), 16);
    });
  });
});
