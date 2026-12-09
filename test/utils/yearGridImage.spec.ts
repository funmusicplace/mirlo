import assert from "node:assert";
import fs from "node:fs/promises";
import path from "node:path";

import prisma from "@mirlo/prisma";
import { describe, it, beforeEach } from "mocha";
import sharp from "sharp";

import { getSiteSettings } from "../../src/utils/settings";
import { uploadFontFile } from "../../src/utils/storage";
import { loadYearGridFonts } from "../../src/utils/yearGridFonts";
import { renderYearGridImages } from "../../src/utils/yearGridImage";
import { clearTables } from "../utils";

const fontsDir = path.join(__dirname, "..", "..", "client", "public", "fonts");

const square = (background: string) =>
  sharp({ create: { width: 600, height: 600, channels: 3, background } })
    .png()
    .toBuffer();

describe("year grid images", () => {
  beforeEach(async () => {
    await clearTables();
  });

  it("renders a story and a link preview PNG", async () => {
    const fonts = await loadYearGridFonts(await getSiteSettings());
    const tiles = await Promise.all(
      Array.from({ length: 31 }, async (_, i) =>
        i % 2
          ? { label: "Tidal Hours" }
          : { image: await square("#e63946"), label: "x" }
      )
    );

    const { story, og } = await renderYearGridImages({
      headline: "My 2026 in music",
      description: "x ".repeat(75),
      name: "Fan",
      address: "mirlo.space/fan",
      colors: { background: "#f5f0f0", text: "#111111" },
      avatar: await square("#333333"),
      tiles,
      fonts,
    });

    const storyMeta = await sharp(story).metadata();
    assert.deepEqual(
      [storyMeta.format, storyMeta.width, storyMeta.height],
      ["png", 1080, 1920]
    );
    const ogMeta = await sharp(og).metadata();
    assert.deepEqual(
      [ogMeta.format, ogMeta.width, ogMeta.height],
      ["png", 1200, 630]
    );
  });

  it("uses the instance's woff2 font, else Cubano", async () => {
    const cubano = await fs.readFile(path.join(fontsDir, "cubano-sharp.otf"));
    const fallback = await loadYearGridFonts(await getSiteSettings());
    assert.ok(fallback.every((font) => font.data.equals(cubano)));

    const font = await prisma.font.create({
      data: {
        name: "Body",
        category: "sans",
        files: {
          create: {
            format: "woff2",
            weightMin: 400,
            weightMax: 400,
            style: "normal",
            byteSize: 1000,
          },
        },
      },
      include: { files: true },
    });
    await uploadFontFile(
      font.id,
      font.files[0].id,
      "woff2",
      await fs.readFile(path.join(fontsDir, "cubano-sharp.woff2"))
    );
    const settings = await getSiteSettings();
    await prisma.settings.update({
      where: { id: settings.id },
      data: { bodyFontId: font.id },
    });

    const [heading, body] = await loadYearGridFonts(await getSiteSettings());
    assert.equal(body.data.readUInt32BE(0), 0x00010000);
    assert.ok(heading.data.equals(body.data));
  });
});
