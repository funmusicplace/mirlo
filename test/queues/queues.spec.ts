import assert from "node:assert";

import { describe, it } from "mocha";

import { generateAlbumQueue } from "../../src/queues/album-queue";
import { catalogExportQueue } from "../../src/queues/catalog-export-queue";
import { moderateImageQueue } from "../../src/queues/moderate-image-queue";
import { imageQueue } from "../../src/queues/processImages";
import { audioQueue } from "../../src/queues/processTrackAudio";
import { scheduledTasksQueue } from "../../src/queues/scheduled-tasks-queue";
import { sendMailQueue } from "../../src/queues/send-mail-queue";
import { sendPostNotificationQueue } from "../../src/queues/send-post-notification-queue";
import { verifyAudioQueue } from "../../src/queues/verify-audio-queue";
import { yearGridImagesQueue } from "../../src/queues/year-grid-images-queue";

describe("queues", () => {
  it("only keep finished jobs for a limited time", () => {
    const queues = [
      generateAlbumQueue,
      catalogExportQueue,
      moderateImageQueue,
      imageQueue,
      audioQueue,
      scheduledTasksQueue,
      sendMailQueue,
      sendPostNotificationQueue,
      verifyAudioQueue,
      yearGridImagesQueue,
    ];
    for (const queue of queues) {
      const { removeOnComplete, removeOnFail } = queue.defaultJobOptions;
      assert.ok(
        typeof removeOnComplete === "object" && "age" in removeOnComplete,
        `${queue.name} keeps completed jobs forever`
      );
      assert.ok(
        typeof removeOnFail === "object" && "age" in removeOnFail,
        `${queue.name} keeps failed jobs forever`
      );
    }
  });
});
