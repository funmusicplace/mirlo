import assert from "node:assert";

import prisma from "@mirlo/prisma";
import * as dotenv from "dotenv";
dotenv.config();
import { describe, it } from "mocha";
import sharp from "sharp";

import generateYearGridImages from "../../src/jobs/generate-year-grid-images";
import {
  getStoredImageBuffer,
  uploadStoredImage,
} from "../../src/utils/storage";
import { loadYearGridImageInput } from "../../src/utils/yearGridImageInput";
import {
  clearTables,
  createProfile,
  createProfileImage,
  createUser,
  mockJob,
} from "../utils";

const setUp = async (publishedAt: Date | null = new Date()) => {
  const { user: fan } = await createUser({ email: "fan@test.com" });
  const listener = await createProfile(fan.id, {
    name: "Fan",
    urlSlug: "fan",
    isListenerProfile: true,
  });
  const { user: artistUser } = await createUser({ email: "artist@test.com" });
  const artist = await createProfile(artistUser.id, { name: "Tidal Hours" });
  const avatar = await createProfileImage(artist.id, "avatar");
  await prisma.image.update({
    where: { id: avatar.id },
    data: { url: [`${avatar.id}-x600`] },
  });
  await uploadStoredImage(
    avatar,
    `${avatar.id}-x600.webp`,
    await sharp({
      create: { width: 600, height: 600, channels: 3, background: "#e63946" },
    })
      .webp()
      .toBuffer(),
    "image/webp"
  );
  const plain = await createProfile(artistUser.id, { name: "No Picture" });
  await prisma.profile.update({
    where: { id: listener.id },
    data: { properties: { colors: { background: "#000000" } } },
  });
  const grid = await prisma.yearGrid.create({
    data: {
      profileId: listener.id,
      year: 2026,
      items: [plain.id, artist.id],
      publishedAt,
    },
  });
  return { grid };
};

const imagesOf = (id: string) =>
  prisma.yearGrid.findUniqueOrThrow({
    where: { id },
    include: { storyImage: true, ogImage: true },
  });

describe("generate-year-grid-images", () => {
  beforeEach(async () => {
    await clearTables();
  });

  it("builds the renderer input from the grid", async () => {
    const { grid } = await setUp();

    const input = await loadYearGridImageInput(
      await prisma.yearGrid.findUniqueOrThrow({
        where: { id: grid.id },
        include: { profile: { include: { avatar: true } } },
      })
    );

    assert.equal(input.headline, "My 2026 in music");
    assert.equal(input.name, "Fan");
    assert.ok(input.address.endsWith("/fan"));
    assert.equal(input.colors.background, "#000000");
    assert.equal(input.colors.text, "#111111");
    assert.equal(input.avatar, undefined);
    assert.deepEqual(
      input.tiles.map((tile) => [tile.label, !!tile.image]),
      [
        ["No Picture", false],
        ["Tidal Hours", true],
      ]
    );
  });

  it("stores a story and a link preview PNG, replacing the previous ones", async () => {
    const { grid } = await setUp();

    await generateYearGridImages(mockJob({ yearGridId: grid.id }));
    const first = await imagesOf(grid.id);
    assert.ok(first.storyImage && first.ogImage);
    const { buffer } = await getStoredImageBuffer(
      first.ogImage,
      first.ogImage.url[0]
    );
    const meta = await sharp(buffer).metadata();
    assert.deepEqual(
      [meta.format, meta.width, meta.height],
      ["png", 1200, 630]
    );

    await generateYearGridImages(mockJob({ yearGridId: grid.id }));
    const second = await imagesOf(grid.id);
    assert.ok(second.storyImage && second.ogImage);
    assert.notEqual(second.storyImage.id, first.storyImage.id);
    assert.notEqual(second.ogImage.id, first.ogImage.id);
    assert.equal(
      await prisma.image.count({
        where: {
          id: { in: [first.storyImage.id, first.ogImage.id] },
          deletedAt: null,
        },
      }),
      0
    );
    await assert.rejects(
      getStoredImageBuffer(first.ogImage, first.ogImage.url[0])
    );
  });

  it("skips grids that aren't published", async () => {
    const { grid } = await setUp(null);

    await generateYearGridImages(mockJob({ yearGridId: grid.id }));

    const after = await imagesOf(grid.id);
    assert.equal(after.storyImageId, null);
    assert.equal(after.ogImageId, null);
  });
});
