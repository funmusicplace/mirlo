import prisma from "@mirlo/prisma";
import { Prisma } from "@mirlo/prisma/client";

import logger from "../../logger";
import { deleteStoredImage } from "../../utils/images";

export const ORPHANED_IMAGE_GRACE_HOURS = 24;

type ImageLinkRelation = Exclude<
  keyof Prisma.ImageWhereInput,
  Prisma.ImageScalarFieldEnum | "AND" | "OR" | "NOT" | "profile"
>;

const unlinked = {
  tiers: { none: {} },
  merchImage: { is: null },
  fundraiserImage: { is: null },
  backgroundOf: { is: null },
  avatarOf: { is: null },
  postImage: { is: null },
  featuredForPost: { none: {} },
  coverOf: { is: null },
  imageOfTrack: { is: null },
  splashOf: { is: null },
  pendingFor: { is: null },
  storyOfYearGrid: { is: null },
  ogOfYearGrid: { is: null },
} satisfies Required<Pick<Prisma.ImageWhereInput, ImageLinkRelation>>;

const cleanUpOrphanedImages = async () => {
  const cutoff = new Date();
  cutoff.setHours(cutoff.getHours() - ORPHANED_IMAGE_GRACE_HOURS);

  const orphans = await prisma.image.findMany({
    where: {
      createdAt: { lt: cutoff },
      ...unlinked,
    },
    select: { id: true, keyPrefix: true },
  });

  for (const image of orphans) {
    await deleteStoredImage(image);
  }

  logger.info(
    `cleanUpOrphanedImages: deleted ${orphans.length} unlinked images older than ${ORPHANED_IMAGE_GRACE_HOURS} hours`
  );
};

export default cleanUpOrphanedImages;
