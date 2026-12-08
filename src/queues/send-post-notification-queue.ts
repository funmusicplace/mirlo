import { QueueEvents } from "bullmq";

import { logger } from "../logger";
import { getSafeErrorContext } from "../utils/logging";

import { createQueue, QUEUE_CONNECTION } from "./createQueue";

export const sendPostNotificationQueue = createQueue("send-post-notification");

export const sendPostNotificationQueueEvents = new QueueEvents(
  "send-post-notification",
  QUEUE_CONNECTION
);

sendPostNotificationQueueEvents.on(
  "completed",
  async (result: { jobId: string; returnvalue?: any }) => {
    logger.info(
      `Job with id ${JSON.stringify(
        result.jobId
      )} has been completed, ${JSON.stringify(result.returnvalue)}`
    );
  }
);

sendPostNotificationQueueEvents.on(
  "stalled",
  async (result: { jobId: string }) => {
    logger.info(`jobId ${result.jobId} stalled`);
  }
);

sendPostNotificationQueueEvents.on(
  "failed",
  async (result: { jobId: string; failedReason?: string; prev?: string }) => {
    try {
      const job = await sendPostNotificationQueue.getJob(result.jobId);
      const failedReason =
        result.failedReason || job?.failedReason || "unknown";
      const latestStack = job?.stacktrace?.[job.stacktrace.length - 1];

      logger.error("send-post-notification job failed", {
        jobId: result.jobId,
        previousState: result.prev,
        failedReason,
        attemptsMade: job?.attemptsMade,
        configuredAttempts: job?.opts?.attempts,
        stack: latestStack,
      });
    } catch (error) {
      logger.error("send-post-notification failed-event handling error", {
        jobId: result.jobId,
        ...getSafeErrorContext(error),
      });
    }
  }
);

sendPostNotificationQueueEvents.on("error", async (error) => {
  logger.error(
    "send-post-notification queue error",
    getSafeErrorContext(error)
  );
});
