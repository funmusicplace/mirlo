import { createQueue } from "./createQueue";

export const COMPLETED_JOB_AGE_SECONDS = 7 * 24 * 60 * 60;

export const scheduledTasksQueue = createQueue("scheduled-tasks", {
  attempts: 1,
  removeOnComplete: { age: COMPLETED_JOB_AGE_SECONDS, count: 1000 },
  removeOnFail: { age: 30 * 24 * 60 * 60, count: 1000 },
});
