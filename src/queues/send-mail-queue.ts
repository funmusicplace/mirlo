import { QueueEvents } from "bullmq";

import { logger } from "../logger";
import { getSafeErrorContext } from "../utils/logging";

import { createQueue, QUEUE_CONNECTION } from "./createQueue";

export const sendMailQueue = createQueue("send-mail", {
  removeOnComplete: { age: 2 * 24 * 60 * 60, count: 3000 },
});

export const BULK_MAIL_PRIORITY = 10;

export const sendMailQueueEvents = new QueueEvents(
  "send-mail",
  QUEUE_CONNECTION
);

sendMailQueueEvents.on(
  "completed",
  async (result: { jobId: string; returnvalue?: any }) => {
    logger.info(
      `Job with id ${JSON.stringify(
        result.jobId
      )} has been completed, ${JSON.stringify(result.returnvalue)}`
    );

    try {
      logger.info("sendMail: done sending email");
    } catch (err) {
      logger.error(`sendMailQueueEvents.completed ${JSON.stringify(err)}`);
    }
  }
);

sendMailQueueEvents.on("stalled", async (result: { jobId: string }) => {
  logger.info(`jobId ${result.jobId} stalled: Marking audio as error`);

  try {
    const job = await sendMailQueue.getJob(result.jobId);
    if (job) {
      logger.info("send email");
    }
  } catch (err) {
    logger.error(`sendMailQueueEvents.stalled ${JSON.stringify(err)}`);
  }
});

sendMailQueueEvents.on("added", async (result: { jobId: string }) => {
  logger.info("send-mail-queue started job id", result.jobId);
});

sendMailQueueEvents.on("error", async (error) => {
  logger.error("send-mail queue error", getSafeErrorContext(error));
});
