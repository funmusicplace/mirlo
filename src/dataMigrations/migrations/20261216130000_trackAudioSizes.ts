import prisma from "@mirlo/prisma";
import { chunk } from "lodash";

import type { DataMigration } from "..";
import logger from "../../logger";
import { headOriginalAudio } from "../../utils/storage";

const PAGE_SIZE = 500;
const CONCURRENCY = 20;

const trackAudioSizes: DataMigration = {
  name: "2026-12-track-audio-sizes",
  run: async () => {
    let filled = 0;
    let missing = 0;
    let failed = 0;
    let cursor: string | undefined;

    for (;;) {
      const page = await prisma.trackAudio.findMany({
        where: {
          size: null,
          uploadState: "SUCCESS",
          fileExtension: { not: null },
        },
        select: { id: true, fileExtension: true },
        orderBy: { id: "asc" },
        take: PAGE_SIZE,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      if (page.length === 0) {
        break;
      }
      cursor = page[page.length - 1].id;

      for (const batch of chunk(page, CONCURRENCY)) {
        await Promise.all(
          batch.map(async ({ id, fileExtension }) => {
            try {
              const size = (await headOriginalAudio(id, fileExtension!))
                ?.ContentLength;
              if (size === undefined) {
                missing += 1;
                return;
              }
              await prisma.trackAudio.update({
                where: { id },
                data: { size },
              });
              filled += 1;
            } catch (e) {
              logger.error(`dataMigrations: couldn't size audio ${id}`, e);
              failed += 1;
            }
          })
        );
      }
    }

    logger.info(
      `dataMigrations: filled ${filled} audio sizes, ${missing} originals missing, ${failed} failed`
    );
    return failed === 0;
  },
};

export default trackAudioSizes;
