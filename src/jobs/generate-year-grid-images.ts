import { randomUUID } from "node:crypto";

import prisma from "@mirlo/prisma";
import { Job } from "bullmq";
import { compact } from "lodash";

import logger from "../logger";
import { deleteStoredImages } from "../utils/images";
import { uploadStoredImage } from "../utils/storage";
import { loadFallbackFonts } from "../utils/yearGridFonts";
import { renderYearGridImages } from "../utils/yearGridImage";
import { loadYearGridImageInput } from "../utils/yearGridImageInput";

const storePng = async (
  buffer: Buffer,
  dimensions: string,
  profileId: number
) => {
  const id = randomUUID();
  const image = await prisma.image.create({
    data: { id, url: [`${id}.png`], dimensions, profileId },
  });
  await uploadStoredImage(image, `${id}.png`, buffer, "image/png");
  return image;
};

const generateYearGridImages = async (job: Job) => {
  const { yearGridId } = job.data as { yearGridId: string };
  const grid = await prisma.yearGrid.findUnique({
    where: { id: yearGridId },
    include: {
      profile: { include: { avatar: true } },
      storyImage: true,
      ogImage: true,
    },
  });
  if (!grid?.publishedAt) {
    logger.info(`Year grid ${yearGridId} is not published, skipping images`);
    return;
  }

  const input = await loadYearGridImageInput(grid);
  const fallbackFonts = await loadFallbackFonts();
  const { story, og } = await renderYearGridImages(input).catch((e) => {
    if (input.fonts === fallbackFonts) {
      throw e;
    }
    logger.warn(`Year grid ${yearGridId}: retrying with the bundled font`, e);
    return renderYearGridImages({ ...input, fonts: fallbackFonts });
  });
  const storyImage = await storePng(story, "story", grid.profileId);
  const ogImage = await storePng(og, "og", grid.profileId);
  const { count } = await prisma.yearGrid.updateMany({
    where: { id: grid.id, publishedAt: grid.publishedAt },
    data: { storyImageId: storyImage.id, ogImageId: ogImage.id },
  });
  await deleteStoredImages(
    count ? compact([grid.storyImage, grid.ogImage]) : [storyImage, ogImage]
  );
};

export default generateYearGridImages;
