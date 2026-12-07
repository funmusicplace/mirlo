import { randomUUID } from "node:crypto";

import prisma from "@mirlo/prisma";
import { Job } from "bullmq";
import { compact } from "lodash";

import logger from "../logger";
import { deleteStoredImages } from "../utils/images";
import { uploadStoredImage } from "../utils/storage";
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

  const { story, og } = await renderYearGridImages(
    await loadYearGridImageInput(grid)
  );
  const storyImage = await storePng(story, "story", grid.profileId);
  const ogImage = await storePng(og, "og", grid.profileId);
  await prisma.yearGrid.update({
    where: { id: grid.id },
    data: { storyImageId: storyImage.id, ogImageId: ogImage.id },
  });
  await deleteStoredImages(compact([grid.storyImage, grid.ogImage]));
};

export default generateYearGridImages;
