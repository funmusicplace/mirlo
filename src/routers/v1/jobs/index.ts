import { JobProgress, JobState } from "bullmq";
import { Request, Response } from "express";

import { generateAlbumQueue } from "../../../queues/album-queue";
import { imageQueue } from "../../../queues/processImages";
import { audioQueue } from "../../../queues/processTrackAudio";
import { yearGridImagesQueue } from "../../../queues/year-grid-images-queue";

const getJobStatus = async (queue: string, jobId: string) => {
  let job;
  if (queue === "generateAlbum") {
    job = await generateAlbumQueue.getJob(jobId);
  } else if (queue === "optimizeImage") {
    job = await imageQueue.getJob(jobId);
  } else if (queue === "yearGridImages") {
    job = await yearGridImagesQueue.getJob(jobId);
  } else {
    job = await audioQueue.getJob(jobId);
  }
  return {
    jobId,
    jobStatus: (await job?.getState()) ?? "unknown",
    progress: job?.progress,
  };
};

export default function () {
  const operations = {
    GET,
  };

  async function GET(req: Request, res: Response) {
    const { ids, queue = "convertAudio" } = req.query as {
      ids: string[];
      queue: string;
    };
    let states: {
      jobId: string;
      jobStatus: JobState | "unknown";
      progress?: JobProgress;
    }[] = [];
    try {
      if (Array.isArray(ids)) {
        for (const id of ids) {
          states.push(await getJobStatus(queue, id));
        }
      } else {
        states.push(await getJobStatus(queue, ids));
      }
    } catch (e) {
      console.error("/jobs", e);
    }

    res.json({ results: states });
  }

  return operations;
}
