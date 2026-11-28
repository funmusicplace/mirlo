import assert from "node:assert";

import * as dotenv from "dotenv";
dotenv.config();
import JSZip from "jszip";
import { describe, it } from "mocha";
import prisma from "@mirlo/prisma";
import sharp from "sharp";

import generateAlbumJob from "../../../src/jobs/generate-album";
import {
  createBucketIfNotExists,
  getAudioBucket,
  getBufferFromStorage,
  getDownloadsBucket,
  getImagesBucket,
  uploadWrapper,
} from "../../../src/utils/storage";
import {
  clearTables,
  createProfile,
  createTrack,
  createTrackGroup,
  createUser,
  createUserTrackGroupPurchase,
  mockJob,
  seedTrackAudio,
} from "../../utils";
import { requestApp } from "../utils";

describe("trackGroups/{id}: generate-album job + download route", () => {
  beforeEach(async () => {
    try {
      await clearTables();
      await createBucketIfNotExists(getAudioBucket());
      await createBucketIfNotExists(getDownloadsBucket());
    } catch (e) {
      console.error(e);
    }
  });

  it("generates a zip containing the track as a WAV file", async function () {
    this.timeout(30_000);

    const { user } = await createUser({ email: "artist@artist.com" });
    const artist = await createProfile(user.id);
    const tg = await createTrackGroup(artist.id, { tracks: [] });
    const tgWithCover = await prisma.trackGroup.findFirstOrThrow({
      where: { id: tg.id },
      include: { cover: true },
    });
    const track = await createTrack(tg.id, {
      title: "My Test Track",
      order: 1,
    });
    const audio = await seedTrackAudio(track.id);

    await generateAlbumJob(
      mockJob({
        trackGroup: tgWithCover,
        format: "wav",
        tracks: [{ ...track, audio, trackArtists: [] }],
      })
    );

    const { buffer } = await getBufferFromStorage(
      getDownloadsBucket(),
      `trackgroup/${tg.id}/wav.zip`
    );
    assert(buffer, "Zip should have been written to storage");

    const zip = await JSZip.loadAsync(buffer);
    const audioFiles = Object.keys(zip.files).filter(
      (f) => !zip.files[f].dir && f.endsWith(".wav")
    );

    assert.equal(audioFiles.length, 1, "Zip should contain one WAV file");
    assert(
      audioFiles[0].includes("My Test Track"),
      `File name should include the track title, got: ${audioFiles[0]}`
    );
  });

  it("zip contains one file per track", async function () {
    this.timeout(30_000);

    const { user } = await createUser({ email: "artist@artist.com" });
    const artist = await createProfile(user.id);
    const tg = await createTrackGroup(artist.id, { tracks: [] });
    const tgWithCover = await prisma.trackGroup.findFirstOrThrow({
      where: { id: tg.id },
      include: { cover: true },
    });

    const tracks = [];
    for (const title of ["First Track", "Second Track"]) {
      const track = await createTrack(tg.id, {
        title,
        order: tracks.length + 1,
      });
      const audio = await seedTrackAudio(track.id);
      tracks.push({ ...track, audio, trackArtists: [] });
    }

    await generateAlbumJob(
      mockJob({
        trackGroup: tgWithCover,
        format: "wav",
        tracks,
      })
    );

    const { buffer } = await getBufferFromStorage(
      getDownloadsBucket(),
      `trackgroup/${tg.id}/wav.zip`
    );
    assert(buffer, "Zip should have been written to storage");
    const zip = await JSZip.loadAsync(buffer);
    const audioFiles = Object.keys(zip.files).filter(
      (f) => !zip.files[f].dir && f.endsWith(".wav")
    );

    assert.equal(audioFiles.length, 2, "Zip should contain one file per track");
  });

  it("the download route serves the generated zip with correct headers", async function () {
    this.timeout(30_000);

    const { user } = await createUser({ email: "artist@artist.com" });
    const artist = await createProfile(user.id);
    const tg = await createTrackGroup(artist.id, { tracks: [] });
    const tgWithCover = await prisma.trackGroup.findFirstOrThrow({
      where: { id: tg.id },
      include: { cover: true },
    });
    const track = await createTrack(tg.id, {
      title: "Download Track",
      order: 1,
    });
    const audio = await seedTrackAudio(track.id);

    await generateAlbumJob(
      mockJob({
        trackGroup: tgWithCover,
        format: "wav",
        tracks: [{ ...track, audio, trackArtists: [] }],
      })
    );

    const { user: purchaser, accessToken } = await createUser({
      email: "purchaser@artist.com",
    });
    await createUserTrackGroupPurchase(purchaser.id, tg.id);

    const response = await requestApp
      .get(`trackGroups/${tg.id}/download?format=wav`)
      .set("Cookie", [`jwt=${accessToken}`])
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => callback(null, Buffer.concat(chunks)));
      });

    assert.equal(response.statusCode, 200);
    assert.equal(response.header["content-type"], "application/zip");
    assert(
      response.header["content-disposition"]?.includes(".zip"),
      `Content-Disposition should reference a zip, got: ${response.header["content-disposition"]}`
    );

    // Verify the response body is a valid non-empty zip
    const zip = await JSZip.loadAsync(response.body as Buffer);
    const files = Object.keys(zip.files).filter((f) => !zip.files[f].dir);
    assert(files.length > 0, "Downloaded zip should contain files");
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

    const pictureWidth = async (buffer: Buffer) => {
      const { parseBuffer } = await import("music-metadata");
      const { common } = await parseBuffer(buffer, "audio/flac");
      const [picture] = common.picture ?? [];
      assert(picture, "expected embedded artwork");
      return (await sharp(picture.data).metadata()).width;
    };

    const setup = async () => {
      await createBucketIfNotExists(getImagesBucket());
      const { user } = await createUser({ email: "artist@artist.com" });
      const artist = await createProfile(user.id);
      const cover = await artwork(8);
      const trackImage = await artwork(16);
      const tg = await createTrackGroup(artist.id, {
        tracks: [],
        cover: { connect: { id: cover.id } },
      });
      const tracks = [];
      for (const [title, image] of [
        ["Own Art", trackImage],
        ["Cover Art", null],
      ] as const) {
        const track = await createTrack(tg.id, {
          title,
          order: tracks.length + 1,
        });
        if (image) {
          await prisma.track.update({
            where: { id: track.id },
            data: { imageId: image.id },
          });
        }
        const audio = await seedTrackAudio(track.id);
        tracks.push({ ...track, audio, trackArtists: [], image });
      }
      const trackGroup = await prisma.trackGroup.findFirstOrThrow({
        where: { id: tg.id },
        include: { cover: true },
      });
      return { trackGroup, tracks };
    };

    it("embeds a track's own image, else the album cover", async function () {
      this.timeout(30_000);
      const { trackGroup, tracks } = await setup();

      await generateAlbumJob(mockJob({ trackGroup, format: "flac", tracks }));

      const { buffer } = await getBufferFromStorage(
        getDownloadsBucket(),
        `trackgroup/${trackGroup.id}/flac.zip`
      );
      const zip = await JSZip.loadAsync(buffer!);
      const file = (name: string) =>
        zip.file(new RegExp(name))[0].async("nodebuffer");

      assert.equal(await pictureWidth(await file("Own Art")), 16);
      assert.equal(await pictureWidth(await file("Cover Art")), 8);
      const cover = await sharp(await file("cover.jpg")).metadata();
      assert.equal(cover.width, 8);
      assert.deepEqual(
        Object.keys(zip.files)
          .filter((name) => !name.endsWith(".flac"))
          .sort(),
        ["cover.jpg", "cover.webp"]
      );
    });

    it("uses the track's own image as a single track's cover", async function () {
      this.timeout(30_000);
      const { trackGroup, tracks } = await setup();

      await generateAlbumJob(
        mockJob({
          trackGroup,
          format: "flac",
          tracks: [tracks[0]],
          destinationType: "track",
        })
      );

      const { buffer } = await getBufferFromStorage(
        getDownloadsBucket(),
        `track/${tracks[0].id}/flac.zip`
      );
      const zip = await JSZip.loadAsync(buffer!);
      const file = (name: string) =>
        zip.file(new RegExp(name))[0].async("nodebuffer");

      assert.equal(await pictureWidth(await file("Own Art")), 16);
      const cover = await sharp(await file("cover.jpg")).metadata();
      assert.equal(cover.width, 16);
    });
  });
});
