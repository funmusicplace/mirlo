import type { IAudioMetadata, IPicture } from "music-metadata";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { prescanAudioFiles } from "./utils";

const pictures = new Map<string, IPicture>();
const trackNumbers = new Map<string, number>();

vi.mock("music-metadata", () => ({
  parseBlob: async (file: File) =>
    ({
      format: {},
      native: {},
      common: {
        track: { no: trackNumbers.get(file.name) ?? null, of: null },
        disk: { no: null, of: null },
        picture: pictures.has(file.name) ? [pictures.get(file.name)] : [],
      },
    }) as unknown as IAudioMetadata,
}));

const audio = (name: string) => new File(["x"], name, { type: "audio/flac" });
const picture = (byte: number, format = "image/jpeg"): IPicture => ({
  format,
  data: new Uint8Array([byte, byte, byte]),
});

describe("prescanAudioFiles", () => {
  beforeEach(() => {
    pictures.clear();
    trackNumbers.clear();
  });

  test("offers each distinct embedded picture as a cover, in track order", async () => {
    pictures.set("b.flac", picture(1));
    pictures.set("a.flac", picture(2, "image/png"));
    trackNumbers.set("a.flac", 1);
    trackNumbers.set("b.flac", 2);

    const result = await prescanAudioFiles([audio("b.flac"), audio("a.flac")]);

    expect(result.imageFiles).toMatchObject([
      {
        name: "embedded-art.png",
        embedded: true,
        dataUrl: "data:image/png;base64,AgIC",
      },
      {
        name: "embedded-art.jpg",
        embedded: true,
        dataUrl: "data:image/jpeg;base64,AQEB",
      },
    ]);
    expect(result.imageFiles[0].file.type).toBe("image/png");
    expect(result.audioFiles.map((af) => af.artImageIndex)).toEqual([1, 0]);
  });

  test("lists the embedded art after the zip's own images", async () => {
    pictures.set("a.flac", picture(1));
    const cover = new File(["img"], "cover.jpg", { type: "image/jpeg" });

    const result = await prescanAudioFiles([audio("a.flac"), cover]);

    expect(result.imageFiles.map((img) => img.name)).toEqual([
      "cover.jpg",
      "embedded-art.jpg",
    ]);
    expect(result.audioFiles[0].artImageIndex).toBe(1);
  });

  test("tracks sharing a picture point at one cover choice", async () => {
    pictures.set("a.flac", picture(1));
    pictures.set("b.flac", picture(1));

    const result = await prescanAudioFiles([
      audio("a.flac"),
      audio("b.flac"),
      audio("c.flac"),
    ]);

    expect(result.imageFiles).toHaveLength(1);
    expect(result.audioFiles.map((af) => af.artImageIndex)).toEqual([
      0,
      0,
      undefined,
    ]);
  });

  test("encodes a picture shared by several tracks only once", async () => {
    const readAsDataURL = vi.spyOn(FileReader.prototype, "readAsDataURL");
    pictures.set("a.flac", picture(1));
    pictures.set("b.flac", picture(1));
    pictures.set("c.flac", picture(1));

    try {
      await prescanAudioFiles([
        audio("a.flac"),
        audio("b.flac"),
        audio("c.flac"),
      ]);

      expect(readAsDataURL).toHaveBeenCalledTimes(1);
    } finally {
      readAsDataURL.mockRestore();
    }
  });

  test("still groups shared pictures when they can't be hashed", async () => {
    vi.stubGlobal("crypto", {});
    pictures.set("a.flac", picture(1));
    pictures.set("b.flac", picture(1));
    pictures.set("c.flac", picture(2));

    try {
      const result = await prescanAudioFiles([
        audio("a.flac"),
        audio("b.flac"),
        audio("c.flac"),
      ]);

      expect(result.imageFiles).toHaveLength(2);
      expect(result.audioFiles.map((af) => af.artImageIndex)).toEqual([
        0, 0, 1,
      ]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test("adds nothing when no track has embedded art", async () => {
    const result = await prescanAudioFiles([audio("a.flac")]);

    expect(result.imageFiles).toEqual([]);
  });
});
