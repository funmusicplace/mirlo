import prisma from "@mirlo/prisma";

import logger from "../../logger";
import {
  abortStaleArchiveUploads,
  forEachArchivePage,
  removeDownloadsObject,
} from "../../utils/storage";

const DAY_MS = 24 * 60 * 60 * 1000;

const cleanUpCatalogExportArchives = async (now = new Date()) => {
  const referenced = new Map(
    (
      await prisma.catalogExport.findMany({
        where: { archiveKey: { not: null } },
        select: { archiveKey: true, archiveExpiresAt: true },
      })
    ).map((catalogExport) => [
      catalogExport.archiveKey,
      catalogExport.archiveExpiresAt,
    ])
  );
  let removed = 0;

  await forEachArchivePage(async (archives) => {
    for (const archive of archives) {
      const expiresAt = referenced.get(archive.key);
      const expired = referenced.has(archive.key)
        ? expiresAt!.getTime() < now.getTime() - DAY_MS
        : archive.lastModified.getTime() < now.getTime() - DAY_MS;
      if (expired) {
        await removeDownloadsObject(archive.key);
        removed += 1;
      }
    }
  });

  await abortStaleArchiveUploads(new Date(now.getTime() - DAY_MS));
  logger.info(`cleanUpCatalogExportArchives: removed ${removed} archives`);
};

export default cleanUpCatalogExportArchives;
