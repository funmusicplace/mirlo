import { Queue } from "bullmq";

import { REDIS_CONFIG } from "../config/redis";

const DAY_SECONDS = 24 * 60 * 60;
const TICK_DELAY_MS = 30 * 1000;

export const catalogExportQueue = new Queue("catalog-export", {
  prefix: "mirlo",
  connection: REDIS_CONFIG,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 60 * 1000 },
    removeOnComplete: { age: 7 * DAY_SECONDS, count: 1000 },
    removeOnFail: { age: 7 * DAY_SECONDS },
  },
});

export type CoordinateCatalogExportData = {
  catalogExportId: number;
  requestedAt: string;
  tick: number;
};

export const addCoordinatorTick = (
  catalogExportId: number,
  requestedAt: Date,
  tick: number
) => {
  const data: CoordinateCatalogExportData = {
    catalogExportId,
    requestedAt: requestedAt.toISOString(),
    tick,
  };
  return catalogExportQueue.add("coordinate-catalog-export", data, {
    jobId: `${catalogExportId}-${requestedAt.getTime()}-${tick}`,
    delay: tick === 0 ? 0 : TICK_DELAY_MS,
  });
};
