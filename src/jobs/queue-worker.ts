#!/usr/bin/env node
import "../instrument";

import { Job, Worker, WorkerOptions } from "bullmq";
import * as dotenv from "dotenv";
dotenv.config();
import winston from "winston";
import yargs from "yargs";

import { runPendingDataMigrations } from "../dataMigrations";
import { QUEUE_CONNECTION } from "../queues/createQueue";
import { getSiteSettings } from "../utils/settings";
import { setBucketConfig, ensureAllBucketsExist } from "../utils/storage";

import coordinateCatalogExportJob, {
  onCoordinateCatalogExportFailed,
} from "./coordinate-catalog-export";
import generateAlbumJob from "./generate-album";
import generateYearGridImagesJob from "./generate-year-grid-images";
import moderateImage from "./moderate-image";
import optimizeImage from "./optimize-image";
import scheduledTasksJob, {
  registerScheduledTasks,
  removeScheduledTasks,
} from "./scheduled-tasks";
import sendMail from "./send-mail";
import sendPostNotification from "./send-post-notification";
import uploadAudioJob from "./upload-audio";
import verifyAudioJob from "./verify-audio";

import "../queues/send-mail-queue";
import "../queues/send-post-notification-queue";

export const logger = winston.createLogger({
  level: "info",
  format: winston.format.json(),
  defaultMeta: { service: "background-queue" },
  transports: [
    new winston.transports.Console({
      level: "debug",
      format: winston.format.simple(),
    }),
    new winston.transports.File({
      filename: "error.log",
      level: "error",
    }),
  ],
});

const SETTINGS_RETRY_DELAY_MS = 5000;
const SETTINGS_MAX_ATTEMPTS = 24;

const LONG_LOCK = {
  lockDuration: 10 * 60 * 1000,
  lockRenewTime: 5 * 60 * 1000,
};

// change bucket config at runtime
const withFreshBucketConfig =
  (processor: (job: Job) => Promise<any>) => async (job: Job) => {
    const settings = await getSiteSettings();
    setBucketConfig(settings.bucketNames);
    return processor(job);
  };

const formatMb = (bytes: number) => `${Math.round(bytes / 1024 / 1024)}MB`;

// Memory logging for queues.
const withMemoryLogging =
  (queueName: string, processor: (job: Job) => Promise<any>) =>
  async (job: Job) => {
    const before = process.memoryUsage();
    logger.info(
      `memory:${queueName}: jobId=${job.id} start rss=${formatMb(before.rss)} heapUsed=${formatMb(before.heapUsed)}`
    );
    try {
      return await processor(job);
    } finally {
      const after = process.memoryUsage();
      logger.info(
        `memory:${queueName}: jobId=${job.id} end rss=${formatMb(after.rss)} heapUsed=${formatMb(after.heapUsed)} rssDelta=${formatMb(after.rss - before.rss)}`
      );
    }
  };

const workers: Worker[] = [];

/**
 * Factory function to create a worker with standard event logging
 */
function createWorkerWithLogging(
  queueName: string,
  processor: (job: Job) => Promise<unknown>,
  options: Partial<WorkerOptions> = {},
  includeActiveEvent = false
): Worker {
  const worker = new Worker(
    queueName,
    withMemoryLogging(queueName, withFreshBucketConfig(processor)),
    { ...QUEUE_CONNECTION, ...options }
  );
  workers.push(worker);
  logger.info(`${queueName} worker started`);

  if (includeActiveEvent) {
    worker.on("active", (job: Job) => {
      logger.info(`active:${queueName}: jobId=${job.id}`);
    });
  }

  worker.on("completed", (job: Job) => {
    logger.info(
      includeActiveEvent
        ? `completed:${queueName}: jobId=${job.id}`
        : `completed:${queueName}`
    );
  });

  worker.on("failed", (job?: Job, err?: any) => {
    logger.error(
      includeActiveEvent
        ? `failed:${queueName}: jobId=${job?.id}`
        : `failed:${queueName}`,
      err
    );
  });

  worker.on("error", (err: any) => {
    logger.error(`error:${queueName}`, err);
  });

  return worker;
}

// Let in-flight jobs finish before exiting, so a deploy doesn't kill a
// scheduled task (which is never retried) partway through
const shutdown = async (signal: string) => {
  logger.info(`${signal} received, closing workers`);
  try {
    await Promise.all(workers.map((worker) => worker.close()));
    process.exit(0);
  } catch (e) {
    logger.error("Error closing workers", e);
    process.exit(1);
  }
};

yargs
  .command("run", "starts file processing queue", async (argv: any) => {
    process.once("SIGTERM", () => shutdown("SIGTERM"));
    process.once("SIGINT", () => shutdown("SIGINT"));
    process.on("unhandledRejection", (reason) => {
      logger.error(`Unhandled promise rejection: ${reason}`);
    });
    const settings = await getSiteSettingsWhenReady();
    setBucketConfig(settings.bucketNames);
    ensureAllBucketsExist().catch((e) => {
      logger.error("Failed to eagerly create storage buckets on boot");
      logger.error(e);
    });
    startDataMigrations();
    logger.info(
      `STARTING WORKER QUEUE (commit ${process.env.RENDER_GIT_COMMIT ?? "unknown"})`
    );
    createWorkerWithLogging("upload-audio", uploadAudioJob, LONG_LOCK);
    createWorkerWithLogging("verify-audio", verifyAudioJob);
    createWorkerWithLogging("optimize-image", optimizeImage);
    createWorkerWithLogging("moderate-image", moderateImage);
    createWorkerWithLogging(
      "generate-year-grid-images",
      generateYearGridImagesJob
    );
    createWorkerWithLogging(
      "generate-album",
      generateAlbumJob,
      LONG_LOCK,
      true
    );
    catalogExportQueueWorker();
    createWorkerWithLogging("send-mail", sendMail);
    createWorkerWithLogging("send-post-notification", sendPostNotification);
    scheduledTasksQueueWorker();
  })
  .help().argv;

async function getSiteSettingsWhenReady() {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await getSiteSettings();
    } catch (e) {
      if (attempt >= SETTINGS_MAX_ATTEMPTS) {
        logger.error(
          `Could not read the site settings after ${SETTINGS_MAX_ATTEMPTS} attempts, exiting`,
          e
        );
        process.exit(1);
      }
      logger.warn(
        `Could not read the site settings, retrying in ${SETTINGS_RETRY_DELAY_MS / 1000}s`,
        e
      );
      await new Promise((resolve) =>
        setTimeout(resolve, SETTINGS_RETRY_DELAY_MS)
      );
    }
  }
}

function startDataMigrations() {
  if (process.env.DATA_MIGRATIONS_ENABLED === "false") {
    logger.info("Data migrations disabled (DATA_MIGRATIONS_ENABLED=false)");
    return;
  }
  runPendingDataMigrations().catch((e) => {
    logger.error("Data migrations failed to run", e);
  });
}

async function catalogExportQueueWorker() {
  const worker = createWorkerWithLogging(
    "catalog-export",
    coordinateCatalogExportJob,
    { ...LONG_LOCK, concurrency: 1 },
    true
  );
  worker.on("failed", (job?: Job) => {
    onCoordinateCatalogExportFailed(job).catch((e) => {
      logger.error(
        `catalog-export: couldn't record failure of job ${job?.id}`,
        e
      );
    });
  });
}

async function scheduledTasksQueueWorker() {
  if (process.env.SCHEDULED_TASKS_ENABLED === "false") {
    logger.info("Scheduled tasks disabled (SCHEDULED_TASKS_ENABLED=false)");
    removeScheduledTasks().catch((e) => {
      logger.error("Failed to remove scheduled tasks", e);
    });
    return;
  }

  createWorkerWithLogging(
    "scheduled-tasks",
    scheduledTasksJob,
    {
      ...LONG_LOCK,
      concurrency: 1,
      // Never re-run a stalled task (it may have sent emails), and give it a
      // long lock so heavy jobs elsewhere in this process don't make it stall
      maxStalledCount: 0,
    },
    true
  );
  registerScheduledTasks().catch((e) => {
    // Exit so the platform restarts us, rather than running with nothing scheduled
    logger.error("Failed to register scheduled tasks", e);
    process.exit(1);
  });
}
