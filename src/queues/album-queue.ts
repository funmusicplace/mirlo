import { Job } from "bullmq";

import { logger } from "../logger";
import type { ZipTarget } from "../utils/storage";

import { createQueue, LONG_JOB_OPTIONS } from "./createQueue";

const EXPORT_PRIORITY = 10;

export const generateAlbumQueue = createQueue(
  "generate-album",
  LONG_JOB_OPTIONS
);

export type ZipJobData = {
  target: ZipTarget;
  format: string;
  requestedByUserIds: number[];
};

export const zipJobId = (target: ZipTarget, format: string) =>
  `${target.type}-${target.id}-${format}-v${target.version}`;

const appendRequester = async (job: Job, requestedByUserId?: number) => {
  const existing: number[] = job.data.requestedByUserIds;
  if (requestedByUserId && !existing.includes(requestedByUserId)) {
    await job.updateData({
      ...job.data,
      requestedByUserIds: [...existing, requestedByUserId],
    });
  }
};

export const startGeneratingZip = async ({
  target,
  format,
  requestedByUserId,
  forExport = false,
}: {
  target: ZipTarget;
  format: string;
  requestedByUserId?: number;
  forExport?: boolean;
}): Promise<string> => {
  const jobId = zipJobId(target, format);
  const existing = await generateAlbumQueue.getJob(jobId);
  const addJob = () => {
    const data: ZipJobData = { target, format, requestedByUserIds: [] };
    return generateAlbumQueue.add("generate-album", data, {
      jobId,
      priority: forExport ? EXPORT_PRIORITY : undefined,
    });
  };

  if (!existing) {
    await addJob();
  } else {
    const state = await existing.getState();
    if (state === "completed" || state === "failed") {
      try {
        await existing.retry(state, {
          resetAttemptsMade: true,
          resetAttemptsStarted: true,
        });
        if (forExport) {
          await existing.changePriority({ priority: EXPORT_PRIORITY });
        }
      } catch (e) {
        logger.info(`generate-album: couldn't retry ${jobId}: ${e}`);
        if (!(await generateAlbumQueue.getJob(jobId))) {
          await addJob();
        }
      }
    } else if (!forExport && state === "prioritized") {
      await existing.changePriority({ priority: 0 });
    }
  }

  const job = await generateAlbumQueue.getJob(jobId);
  if (job) {
    await appendRequester(job, requestedByUserId);
  }

  return jobId;
};
