import { createQueue, LONG_JOB_OPTIONS } from "./createQueue";

const TICK_DELAY_MS = 30 * 1000;

export const catalogExportQueue = createQueue(
  "catalog-export",
  LONG_JOB_OPTIONS
);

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
