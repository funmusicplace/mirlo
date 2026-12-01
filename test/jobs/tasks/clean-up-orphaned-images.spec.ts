import assert from "assert";

import prisma from "@mirlo/prisma";
import * as dotenv from "dotenv";
dotenv.config();
import { beforeEach, describe, it } from "mocha";

import cleanUpOrphanedImages, {
  ORPHANED_IMAGE_GRACE_HOURS,
} from "../../../src/jobs/tasks/clean-up-orphaned-images";
import { deleteStoredImage } from "../../../src/utils/images";
import {
  clearTables,
  createFundraiser,
  createProfile,
  createProfileImage,
  createTrack,
  createTrackGroup,
  createUser,
} from "../../utils";

describe("clean-up-orphaned-images", () => {
  beforeEach(async () => {
    await clearTables();
  });

  it("soft-deletes old unlinked images and keeps linked or recent ones", async () => {
    const { user } = await createUser({ email: "artist@test.com" });
    const profile = await createProfile(user.id);
    const old = new Date();
    old.setHours(old.getHours() - ORPHANED_IMAGE_GRACE_HOURS - 1);

    const orphan = await prisma.image.create({
      data: { dimensions: "square", profileId: profile.id, createdAt: old },
    });
    const recent = await prisma.image.create({
      data: { dimensions: "square", profileId: profile.id },
    });
    const avatar = await createProfileImage(profile.id, "avatar");
    await prisma.image.update({
      where: { id: avatar.id },
      data: { createdAt: old },
    });
    const fundraiser = await createFundraiser(profile.id);
    const fundraiserImage = await prisma.image.create({
      data: {
        dimensions: "square",
        profileId: profile.id,
        createdAt: old,
        fundraiserImage: { create: { fundraiserId: fundraiser.id } },
      },
    });

    const trackGroup = await createTrackGroup(profile.id);
    const track = await createTrack(trackGroup.id);
    const trackImage = await prisma.image.create({
      data: {
        dimensions: "square",
        profileId: profile.id,
        createdAt: old,
        imageOfTrack: { connect: { id: track.id } },
      },
    });

    await cleanUpOrphanedImages();

    const left = await prisma.image.findMany({ select: { id: true } });
    assert.deepEqual(
      left.map((i) => i.id).sort(),
      [
        recent.id,
        avatar.id,
        fundraiserImage.id,
        trackImage.id,
        trackGroup.coverImageId,
      ].sort()
    );
    const deleted = await prisma.image.findFirst({
      where: { id: orphan.id, deletedAt: { not: null } },
    });
    assert.ok(deleted);
  });

  it("unlinks a deleted image from its track", async () => {
    const { user } = await createUser({ email: "artist@test.com" });
    const profile = await createProfile(user.id);
    const trackGroup = await createTrackGroup(profile.id);
    const track = await createTrack(trackGroup.id);
    const image = await prisma.image.create({
      data: {
        dimensions: "square",
        profileId: profile.id,
        imageOfTrack: { connect: { id: track.id } },
      },
    });

    await deleteStoredImage(image);

    const after = await prisma.track.findUnique({ where: { id: track.id } });
    assert.equal(after?.imageId, null);
  });
});
