import prisma from "@mirlo/prisma";
import { uniq } from "lodash";

import logger from "../../logger";
import {
  forEachStoredZipPage,
  removeDownloadsObject,
} from "../../utils/storage";

const ZIP_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const cleanUpExpiredZips = async (now = new Date()) => {
  const cutoff = new Date(now.getTime() - ZIP_TTL_MS);
  let removed = 0;

  await forEachStoredZipPage(async (zips) => {
    const versioned = zips.flatMap((zip) => (zip.legacy ? [] : [zip]));
    const idsOf = (type: "track" | "trackGroup") =>
      uniq(versioned.filter((zip) => zip.type === type).map((zip) => zip.id));
    const trackGroupIds = idsOf("trackGroup");
    const trackIds = idsOf("track");

    const [trackGroups, tracks, downloads] = await Promise.all([
      prisma.trackGroup.findMany({
        where: { id: { in: trackGroupIds } },
        select: { id: true, downloadVersion: true },
      }),
      prisma.track.findMany({
        where: { id: { in: trackIds } },
        select: { id: true, trackGroup: { select: { downloadVersion: true } } },
      }),
      prisma.trackGroupDownload.findMany({
        where: {
          trackGroupId: { in: trackGroupIds },
          createdAt: { gte: cutoff },
        },
        distinct: ["trackGroupId"],
        select: { trackGroupId: true },
      }),
    ]);

    const currentVersion = {
      trackGroup: new Map(
        trackGroups.map((trackGroup) => [
          trackGroup.id,
          trackGroup.downloadVersion,
        ])
      ),
      track: new Map(
        tracks.map((track) => [track.id, track.trackGroup.downloadVersion])
      ),
    };
    const downloaded = new Set(downloads.map((row) => row.trackGroupId));

    for (const zip of zips) {
      const expired =
        zip.legacy ||
        currentVersion[zip.type].get(zip.id) !== zip.version ||
        (zip.lastModified < cutoff &&
          !(zip.type === "trackGroup" && downloaded.has(zip.id)));
      if (expired) {
        await removeDownloadsObject(zip.key);
        removed += 1;
      }
    }
  });

  logger.info(`cleanUpExpiredZips: removed ${removed} zips`);
};

export default cleanUpExpiredZips;
