import { DefaultJobOptions, Queue } from "bullmq";

import { REDIS_CONFIG } from "../config/redis";

const DAY_SECONDS = 24 * 60 * 60;

export const QUEUE_CONNECTION = {
  prefix: "mirlo",
  connection: REDIS_CONFIG,
};

const DEFAULT_JOB_OPTIONS: DefaultJobOptions = {
  attempts: 3,
  backoff: { type: "exponential", delay: 10_000 },
  removeOnComplete: { age: 2 * DAY_SECONDS, count: 1000 },
  removeOnFail: { age: 14 * DAY_SECONDS, count: 5000 },
};

export const LONG_JOB_OPTIONS: DefaultJobOptions = {
  backoff: { type: "exponential", delay: 60 * 1000 },
  removeOnComplete: { age: 7 * DAY_SECONDS, count: 1000 },
  removeOnFail: { age: 7 * DAY_SECONDS },
};

export const createQueue = (name: string, jobOptions: DefaultJobOptions = {}) =>
  new Queue(name, {
    ...QUEUE_CONNECTION,
    defaultJobOptions: { ...DEFAULT_JOB_OPTIONS, ...jobOptions },
  });
