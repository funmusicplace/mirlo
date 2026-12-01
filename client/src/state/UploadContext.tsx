import {
  TrackData,
  convertMetaData,
  fileListIntoArray,
  parse,
  produceNewStatus,
  sha256,
} from "components/ManageArtist/utils";
import { compact, countBy, difference, includes, maxBy, pick } from "lodash";
import { useInstanceSettings } from "queries/instanceSettings";
import React from "react";
import { useTranslation } from "react-i18next";
import api from "services/api";
import { useSnackbar } from "state/SnackbarContext";

const timeInBetweenUploads = 5000;

export type UploadQueueItem = {
  title: string;
  status: number;
  trackGroupId: number;
  image?: string; // base64 data URL or URL string
};

export type ImageQueueItem = {
  id: string;
  name: string;
  status: "waiting" | "active" | "completed" | "failed";
  thumbnail?: string;
  resourceKey?: string;
};

type Trackgroup = {
  artistId?: number;
  id: number;
  tracks: Track[];
  releaseArtists?: ArtistLink[];
};

type EnqueueArgs = {
  trackgroup: Trackgroup;
  files: FileList | File[];
  reload?: (newTrack?: Track) => unknown;
  albumCover?: File;
};

type EnqueueImageArgs = {
  name: string;
  endpoint: string;
  file: File;
  thumbnail?: string;
  resourceKey?: string;
  onComplete?: () => void;
};

export type TrackedImageJob = {
  key: string;
  jobId: string;
  file?: File;
};

type TrackImageJobArgs = TrackedImageJob & {
  onComplete?: () => unknown;
  onFailed?: () => void;
};

type ImageJobEntry = {
  jobId: string;
  itemId?: string;
  key?: string;
  onComplete?: () => unknown;
  onFailed?: () => void;
};

type UploadContextValue = {
  queue: UploadQueueItem[];
  imageQueue: ImageQueueItem[];
  trackedImageJobs: TrackedImageJob[];
  isActive: boolean;
  activeTrackGroupIds: number[];
  enqueue: (args: EnqueueArgs) => void;
  enqueueImage: (args: EnqueueImageArgs) => void;
  trackImageJob: (args: TrackImageJobArgs) => void;
  untrackImageJob: (key: string) => void;
};

const UploadContext = React.createContext<UploadContextValue>({
  queue: [],
  imageQueue: [],
  trackedImageJobs: [],
  isActive: false,
  activeTrackGroupIds: [],
  enqueue: () => {},
  enqueueImage: () => {},
  trackImageJob: () => {},
  untrackImageJob: () => {},
});

const alertUser = (event: BeforeUnloadEvent) => {
  event.preventDefault();
  event.returnValue = "Upload in progress. Are you sure you want to leave?";
};

type OrderedTrackData = { order: number; t: TrackData; artwork?: File };

const distinctArtwork = async (
  tracks: OrderedTrackData[],
  albumCover: Blob
) => {
  const pictures = tracks.map(({ t }) => t.metadata.common.picture?.[0]);
  const hashes = await Promise.all(
    pictures.map((picture) => (picture ? sha256(picture.data) : undefined))
  );
  const coverHash = await sha256(await albumCover.arrayBuffer());
  const counts = countBy(compact(hashes));
  const mostCommon = maxBy(Object.keys(counts), (hash) => counts[hash]);
  const albumArt = counts[coverHash]
    ? [coverHash]
    : compact([
        coverHash,
        mostCommon && (counts[mostCommon] > 1 || tracks.length === 1)
          ? mostCommon
          : undefined,
      ]);
  return pictures.map((picture, i) =>
    picture && !includes(albumArt, hashes[i])
      ? new File([picture.data], "artwork", { type: picture.format })
      : undefined
  );
};

export const UploadContextProvider: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => {
  const snackbar = useSnackbar();
  const { t } = useTranslation("translation", { keyPrefix: "uploadPanel" });
  const { t: tTrack } = useTranslation("translation", {
    keyPrefix: "trackDetails",
  });
  const { contactEmail } = useInstanceSettings();
  const [queue, setQueue] = React.useState<UploadQueueItem[]>([]);
  const [imageQueue, setImageQueue] = React.useState<ImageQueueItem[]>([]);
  const [trackedImageJobs, setTrackedImageJobs] = React.useState<
    TrackedImageJob[]
  >([]);
  const activeBatchesRef = React.useRef<Set<number>>(new Set());
  const pendingBatchesRef = React.useRef<
    {
      trackgroup: Trackgroup;
      tracks: OrderedTrackData[];
      reload?: (newTrack?: Track) => unknown;
    }[]
  >([]);
  const runningRef = React.useRef(false);
  const imageJobsRef = React.useRef<ImageJobEntry[]>([]);
  const imagePollerRef = React.useRef<
    ReturnType<typeof setInterval> | undefined
  >(undefined);
  const thumbnailsRef = React.useRef<string[]>([]);

  React.useEffect(() => {
    const thumbnails = compact(imageQueue.map((item) => item.thumbnail));
    difference(thumbnailsRef.current, thumbnails).forEach((url) =>
      URL.revokeObjectURL(url)
    );
    thumbnailsRef.current = thumbnails;
  }, [imageQueue]);

  const startImagePolling = React.useCallback(() => {
    if (imagePollerRef.current !== undefined) return;
    imagePollerRef.current = setInterval(async () => {
      const jobs = imageJobsRef.current;
      if (jobs.length === 0) {
        clearInterval(imagePollerRef.current);
        imagePollerRef.current = undefined;
        return;
      }
      try {
        const result = await api.getMany<{ jobStatus: string; jobId: string }>(
          `jobs?queue=optimizeImage&${jobs.map((j) => `ids=${j.jobId}`).join("&")}`
        );
        setImageQueue((q) =>
          q.map((item) => {
            const job = jobs.find((j) => j.itemId === item.id);
            if (!job) return item;
            const jobResult = result.results.find((r) => r.jobId === job.jobId);
            if (!jobResult) return item;
            const status: ImageQueueItem["status"] =
              jobResult.jobStatus === "completed" ||
              jobResult.jobStatus === "unknown"
                ? "completed"
                : jobResult.jobStatus === "failed"
                  ? "failed"
                  : "active";
            return { ...item, status };
          })
        );
        const done = result.results.filter(
          (r) =>
            r.jobStatus === "completed" ||
            r.jobStatus === "unknown" ||
            r.jobStatus === "failed"
        );
        for (const doneJob of done) {
          const jobEntry = imageJobsRef.current.find(
            (j) => j.jobId === doneJob.jobId
          );
          if (jobEntry) {
            imageJobsRef.current = imageJobsRef.current.filter(
              (j) => j.jobId !== doneJob.jobId
            );
            try {
              if (doneJob.jobStatus === "failed") {
                jobEntry.onFailed?.();
              } else {
                await jobEntry.onComplete?.();
              }
            } catch (e) {
              console.error("Error finishing image job", e);
            } finally {
              if (jobEntry.key) {
                setTrackedImageJobs((tracked) =>
                  tracked.filter((j) => j.jobId !== doneJob.jobId)
                );
              }
              if (jobEntry.itemId) {
                setTimeout(() => {
                  setImageQueue((q) =>
                    q.filter((item) => item.id !== jobEntry.itemId)
                  );
                }, 2000);
              }
            }
          }
        }
      } catch (e) {
        console.error("Error polling image jobs", e);
      }
    }, 5000);
  }, []);

  const trackImageJob = React.useCallback(
    ({ key, jobId, file, onComplete, onFailed }: TrackImageJobArgs) => {
      imageJobsRef.current = [
        ...imageJobsRef.current.filter((j) => j.key !== key),
        { key, jobId, onComplete, onFailed },
      ];
      setTrackedImageJobs((tracked) => [
        ...tracked.filter((j) => j.key !== key),
        { key, jobId, file },
      ]);
      startImagePolling();
    },
    [startImagePolling]
  );

  const untrackImageJob = React.useCallback((key: string) => {
    imageJobsRef.current = imageJobsRef.current.filter((j) => j.key !== key);
    setTrackedImageJobs((tracked) => tracked.filter((j) => j.key !== key));
  }, []);

  const enqueueImage = React.useCallback(
    ({
      name,
      endpoint,
      file,
      thumbnail,
      resourceKey,
      onComplete,
    }: EnqueueImageArgs) => {
      const itemId = `img-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      setImageQueue((q) => [
        ...q,
        { id: itemId, name, status: "waiting", thumbnail, resourceKey },
      ]);
      const reportFailure = () =>
        snackbar(t("processingImageFailed", { name }), { type: "warning" });
      (async () => {
        try {
          const response = await api.uploadFile(endpoint, [file]);
          const jobId = response?.result?.jobId;
          if (jobId) {
            imageJobsRef.current = [
              ...imageJobsRef.current,
              { itemId, jobId, onComplete, onFailed: reportFailure },
            ];
            setImageQueue((q) =>
              q.map((item) =>
                item.id === itemId ? { ...item, status: "active" } : item
              )
            );
            startImagePolling();
          } else {
            setImageQueue((q) =>
              q.map((item) =>
                item.id === itemId ? { ...item, status: "completed" } : item
              )
            );
            onComplete?.();
            setTimeout(
              () =>
                setImageQueue((q) => q.filter((item) => item.id !== itemId)),
              2000
            );
          }
        } catch (e) {
          console.error("Error uploading image", e);
          reportFailure();
          setImageQueue((q) =>
            q.map((item) =>
              item.id === itemId ? { ...item, status: "failed" } : item
            )
          );
          setTimeout(
            () => setImageQueue((q) => q.filter((item) => item.id !== itemId)),
            3000
          );
        }
      })();
    },
    [startImagePolling, snackbar, t]
  );

  const runNext = React.useCallback(async () => {
    if (runningRef.current) return;
    const batch = pendingBatchesRef.current.shift();
    if (!batch) return;
    runningRef.current = true;
    activeBatchesRef.current.add(batch.trackgroup.id);

    const { trackgroup, tracks, reload } = batch;

    const uploadNext = async (
      remainingTracks: OrderedTrackData[]
    ): Promise<void> => {
      const firstTrack = remainingTracks.pop();
      if (!firstTrack) {
        return;
      }

      const metadata = pick(firstTrack.t.metadata, ["format", "common"]);
      delete metadata.common.picture;
      const packet = {
        title: firstTrack.t.title,
        filename: firstTrack.t.file.name,
        metadata,
        artistId: trackgroup.artistId,
        isPreview: firstTrack.t.status === "preview",
        order: firstTrack.order,
        lyrics: Array.isArray(firstTrack.t.lyrics)
          ? firstTrack.t.lyrics.join("\n")
          : firstTrack.t.lyrics,
        isrc: firstTrack.t.isrc,
        trackGroupId: trackgroup.id,
        trackArtists: firstTrack.t.trackArtists.map((a) => ({
          ...a,
          artistId:
            a.artistId && isFinite(+a.artistId) ? +a.artistId : undefined,
        })),
      };

      setQueue((q) => produceNewStatus(q, firstTrack.t.title, 15));

      let newTrack: Track | undefined = undefined;

      try {
        const response = await api.post<
          Partial<Track>,
          { result: Track; uploadUrl: string | null }
        >(`manage/tracks`, packet);

        newTrack = response.result;
        setQueue((q) => produceNewStatus(q, firstTrack.t.title, 25));

        const uploadedDirectly = response.uploadUrl
          ? await fetch(response.uploadUrl, {
              method: "PUT",
              body: firstTrack.t.file,
            })
              .then((result) => result.ok)
              .catch((err) => {
                console.error("Direct upload to storage failed", err);
                return false;
              })
          : false;

        if (uploadedDirectly) {
          await api.put(`manage/tracks/${newTrack.id}/process`, {
            source: "upload",
          });
        } else {
          await api.uploadFile(`manage/tracks/${newTrack.id}/audio`, [
            firstTrack.t.file,
          ]);
        }
        if (firstTrack.artwork) {
          enqueueImage({
            name: tTrack("trackImageAlt", { title: firstTrack.t.title }),
            endpoint: `manage/tracks/${newTrack.id}/image`,
            file: firstTrack.artwork,
            thumbnail: URL.createObjectURL(firstTrack.artwork),
            onComplete: () => reload?.(),
          });
        }
        setQueue((q) => produceNewStatus(q, firstTrack.t.title, 90));
      } catch (e) {
        console.error(e);
        snackbar(
          contactEmail
            ? t("uploadFailedContact", {
                title: packet.title,
                email: contactEmail,
              })
            : t("uploadFailed", { title: packet.title }),
          { type: "warning" }
        );
      }

      if (remainingTracks.length !== 0) {
        setQueue((q) => produceNewStatus(q, firstTrack.t.title, 99));

        await new Promise<void>((resolve) => {
          setTimeout(() => {
            setQueue((q) => produceNewStatus(q, firstTrack.t.title, 100));
            try {
              reload?.(newTrack);
            } catch (err) {
              console.error("reload after track upload failed", err);
            }
            resolve();
          }, timeInBetweenUploads / 2);
        });

        await new Promise<void>((resolve) =>
          setTimeout(resolve, timeInBetweenUploads / 2)
        );

        await uploadNext(remainingTracks);
      } else {
        setQueue((q) => produceNewStatus(q, firstTrack.t.title, 100));
        try {
          reload?.(newTrack);
        } catch (err) {
          console.error("reload after final track upload failed", err);
        }
      }
    };

    try {
      await uploadNext(tracks);
      snackbar(t("uploadsComplete"), { type: "success" });
    } finally {
      activeBatchesRef.current.delete(trackgroup.id);
      runningRef.current = false;
      if (pendingBatchesRef.current.length > 0) {
        runNext();
      }
    }
  }, [snackbar, contactEmail, t, tTrack, enqueueImage]);

  const enqueue = React.useCallback(
    ({ trackgroup, files, reload, albumCover }: EnqueueArgs) => {
      const fileArray =
        files instanceof FileList ? fileListIntoArray(files) : files;
      if (!fileArray.length) return;

      (async () => {
        const parsed = await parse(fileArray);
        const newTracks = parsed
          .sort((a, b) => {
            const firstComparable = a.metadata.common.track.no ?? a.file.name;
            const secondComparable = b.metadata.common.track.no ?? b.file.name;
            return (firstComparable ?? 0) > (secondComparable ?? 0) ? 1 : -1;
          })
          .map((p, i) => convertMetaData(p, i, trackgroup))
          .map((td, i) => ({
            order: Number.isFinite(+td.order) ? Number(td.order) : i + 1,
            t: td,
          }));

        setQueue((q) => [
          ...q,
          ...newTracks.map((nt) => {
            let image: string | undefined;

            if (nt.t.metadata?.common?.picture?.[0]) {
              try {
                const picture = nt.t.metadata.common.picture[0];
                const bytes = new Uint8Array(picture.data);
                const binaryString = bytes.reduce(
                  (data, byte) => data + String.fromCharCode(byte),
                  ""
                );
                const base64 = btoa(binaryString);
                image = `data:${picture.format};base64,${base64}`;
              } catch (error) {
                console.error("Error converting image to base64", error);
              }
            }

            return {
              title: nt.t.title,
              status: 5,
              trackGroupId: trackgroup.id,
              image,
            };
          }),
        ]);

        const artwork = albumCover
          ? await distinctArtwork(newTracks, albumCover).catch((e) => {
              console.error("Error comparing embedded artwork", e);
              snackbar(t("trackArtworkSkipped"), { type: "warning" });
              return [];
            })
          : [];
        pendingBatchesRef.current.push({
          trackgroup,
          tracks: newTracks.map((nt, i) => ({ ...nt, artwork: artwork[i] })),
          reload,
        });
        runNext();
      })();
    },
    [runNext, snackbar, t]
  );

  const isActive = queue.length > 0 || imageQueue.length > 0;

  React.useEffect(() => {
    if (isActive) {
      window.addEventListener("beforeunload", alertUser);
      return () => {
        window.removeEventListener("beforeunload", alertUser);
      };
    }
  }, [isActive]);

  const activeTrackGroupIds = React.useMemo(
    () => Array.from(new Set(queue.map((q) => q.trackGroupId))),
    [queue]
  );

  const value = React.useMemo(
    () => ({
      queue,
      imageQueue,
      trackedImageJobs,
      isActive,
      activeTrackGroupIds,
      enqueue,
      enqueueImage,
      trackImageJob,
      untrackImageJob,
    }),
    [
      queue,
      imageQueue,
      trackedImageJobs,
      isActive,
      activeTrackGroupIds,
      enqueue,
      enqueueImage,
      trackImageJob,
      untrackImageJob,
    ]
  );

  return (
    <UploadContext.Provider value={value}>{children}</UploadContext.Provider>
  );
};

export const useUpload = () => React.useContext(UploadContext);

export default UploadContext;
