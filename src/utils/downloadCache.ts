import prisma from "@mirlo/prisma";

import logger from "../logger";

import { statZip, ZipTarget } from "./storage";

const MISSING_TRACKS_METADATA_KEY = "missing-tracks";

export const downloadableTrackWhere = {
  deletedAt: null,
  audio: { is: { uploadState: "SUCCESS" as const } },
};

export const zipMetadata = (missingTrackCount: number) => ({
  [MISSING_TRACKS_METADATA_KEY]: String(missingTrackCount),
});

export const trackGroupZipTarget = (trackGroup: {
  id: number;
  downloadVersion: number;
}): ZipTarget => ({
  type: "trackGroup",
  id: trackGroup.id,
  trackGroupId: trackGroup.id,
  version: trackGroup.downloadVersion,
});

export const trackZipTarget = (
  track: { id: number; trackGroupId: number },
  trackGroup: { downloadVersion: number }
): ZipTarget => ({
  type: "track",
  id: track.id,
  trackGroupId: track.trackGroupId,
  version: trackGroup.downloadVersion,
});

export const getFreshZip = async (
  target: ZipTarget,
  format: string
): Promise<{ missingTrackCount: number } | null> => {
  const stat = await statZip(target, format);

  if (!stat) {
    return null;
  }

  return {
    missingTrackCount: Number(
      stat.Metadata?.[MISSING_TRACKS_METADATA_KEY] ?? 0
    ),
  };
};

export const clearTrackGroupDownloads = async (trackGroupId: number) => {
  try {
    await prisma.trackGroup.update({
      where: { id: trackGroupId },
      data: { downloadVersion: { increment: 1 } },
    });
    logger.info(`trackGroupId ${trackGroupId}: cached download zips outdated`);
  } catch (e) {
    logger.error(
      `trackGroupId ${trackGroupId}: failed to outdate cached download zips`
    );
    console.error(e);
  }
};

export const clearTrackDownloads = async (trackId: number) => {
  try {
    const track = await prisma.track.findFirst({
      where: { id: trackId },
      select: { trackGroupId: true },
    });

    if (track) {
      await clearTrackGroupDownloads(track.trackGroupId);
    }
  } catch (e) {
    logger.error(`trackId ${trackId}: failed to outdate cached download zips`);
    console.error(e);
  }
};
