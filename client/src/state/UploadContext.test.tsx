import { act, renderHook } from "@testing-library/react";
import { parse } from "components/ManageArtist/utils";
import React from "react";
import api from "services/api";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { UploadContextProvider, useUpload } from "./UploadContext";

vi.mock("services/api", () => ({
  default: {
    uploadFile: vi.fn(),
    getMany: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
  },
}));

vi.mock("components/ManageArtist/utils", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  parse: vi.fn(),
}));

vi.mock("queries/instanceSettings", () => ({
  useInstanceSettings: () => ({ contactEmail: null }),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const renderUpload = () =>
  renderHook(() => useUpload(), {
    wrapper: ({ children }) => (
      <UploadContextProvider>{children}</UploadContextProvider>
    ),
  });

const jobStatus = (jobId: string, status: string) =>
  vi
    .mocked(api.getMany)
    .mockResolvedValue({ results: [{ jobId, jobStatus: status }] } as any);

describe("UploadContext", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(api.uploadFile).mockReset();
    vi.mocked(api.getMany).mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("uploads an enqueued image, shows it in the panel and completes it", async () => {
    vi.mocked(api.uploadFile).mockResolvedValue({
      result: { jobId: "7" },
    } as any);
    jobStatus("7", "completed");
    const onComplete = vi.fn();
    const { result } = renderUpload();
    const file = new File(["x"], "cover.png", { type: "image/png" });

    await act(async () => {
      result.current.enqueueImage({
        name: "Cover",
        endpoint: "manage/trackGroups/1/cover",
        file,
        onComplete,
      });
    });

    expect(api.uploadFile).toHaveBeenCalledWith("manage/trackGroups/1/cover", [
      file,
    ]);
    expect(result.current.imageQueue[0]?.status).toBe("active");
    expect(result.current.isActive).toBe(true);

    await act(() => vi.advanceTimersByTimeAsync(5000));

    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(result.current.imageQueue[0]?.status).toBe("completed");
  });

  test("tracks a job outside the panel and completes it", async () => {
    jobStatus("12", "completed");
    const onComplete = vi.fn();
    const onFailed = vi.fn();
    const { result } = renderUpload();

    act(() =>
      result.current.trackImageJob({
        key: "splashImage",
        jobId: "12",
        onComplete,
        onFailed,
      })
    );

    expect(result.current.trackedImageJobs).toEqual([
      { key: "splashImage", jobId: "12", file: undefined },
    ]);
    expect(result.current.isActive).toBe(false);

    await act(() => vi.advanceTimersByTimeAsync(5000));

    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onFailed).not.toHaveBeenCalled();
    expect(result.current.trackedImageJobs).toEqual([]);
  });

  test("reports a failed tracked job", async () => {
    jobStatus("13", "failed");
    const onComplete = vi.fn();
    const onFailed = vi.fn();
    const { result } = renderUpload();

    act(() =>
      result.current.trackImageJob({
        key: "splashImage",
        jobId: "13",
        onComplete,
        onFailed,
      })
    );
    await act(() => vi.advanceTimersByTimeAsync(5000));

    expect(onFailed).toHaveBeenCalledTimes(1);
    expect(onComplete).not.toHaveBeenCalled();
    expect(result.current.trackedImageJobs).toEqual([]);
  });

  test("stops tracking a job on request", () => {
    const { result } = renderUpload();

    act(() => result.current.trackImageJob({ key: "splashImage", jobId: "1" }));
    act(() => result.current.untrackImageJob("splashImage"));

    expect(result.current.trackedImageJobs).toEqual([]);
  });

  test("replaces a tracked job that has the same key", () => {
    const { result } = renderUpload();

    act(() => result.current.trackImageJob({ key: "splashImage", jobId: "1" }));
    act(() => result.current.trackImageJob({ key: "splashImage", jobId: "2" }));

    expect(result.current.trackedImageJobs).toEqual([
      { key: "splashImage", jobId: "2", file: undefined },
    ]);
  });

  describe("embedded track artwork", () => {
    const A = new Uint8Array([1]);
    const B = new Uint8Array([2, 2]);
    const C = new Uint8Array([3, 3, 3]);
    const D = new Uint8Array([4, 4, 4, 4]);

    const uploadWithPictures = async (
      pictures: (Uint8Array | undefined)[],
      albumCover?: Uint8Array
    ) => {
      vi.mocked(parse).mockResolvedValue(
        pictures.map((data, i) => ({
          file: new File(["audio"], `${i + 1}.flac`),
          metadata: {
            format: {},
            common: {
              title: `Track ${i + 1}`,
              track: { no: i + 1 },
              picture: data ? [{ format: "image/jpeg", data }] : undefined,
            },
          },
        })) as any
      );
      vi.mocked(api.post).mockImplementation(
        async (_endpoint, packet: any) =>
          ({ result: { id: 100 + packet.order }, uploadUrl: null }) as any
      );
      vi.mocked(api.uploadFile).mockResolvedValue({ result: {} } as any);
      const { result } = renderUpload();

      act(() =>
        result.current.enqueue({
          trackgroup: { id: 1, tracks: [] },
          files: [new File(["audio"], "upload.flac")],
          albumCover:
            albumCover &&
            Object.assign(new File([], "cover.jpg"), {
              arrayBuffer: async () => albumCover,
            }),
        })
      );
      await act(() => vi.waitFor(() => expect(api.post).toHaveBeenCalled()));
      await act(() => vi.advanceTimersByTimeAsync(pictures.length * 5000));

      expect(api.post).toHaveBeenCalledTimes(pictures.length);
      expect(result.current.queue).toEqual([]);

      return vi
        .mocked(api.uploadFile)
        .mock.calls.filter(([endpoint]) => endpoint.endsWith("/image"))
        .map(([endpoint, [file]]) => ({
          endpoint,
          type: (file as File).type,
          size: (file as File).size,
        }));
    };

    beforeEach(() => {
      vi.mocked(api.post).mockReset();
      URL.createObjectURL = vi.fn(() => "blob:artwork");
      URL.revokeObjectURL = vi.fn();
    });

    test("uploads no track images when every track shares the album art", async () => {
      expect(await uploadWithPictures([A, A, A], D)).toEqual([]);
    });

    test("uploads each track's art that differs from the most common", async () => {
      const images = await uploadWithPictures([A, A, B, undefined], D);

      expect(images).toEqual([
        { endpoint: "manage/tracks/103/image", type: "image/jpeg", size: 2 },
      ]);
    });

    test("gives every track its own art when all differ", async () => {
      const images = await uploadWithPictures([A, B, C], D);

      expect(images.map(({ endpoint }) => endpoint).sort()).toEqual([
        "manage/tracks/101/image",
        "manage/tracks/102/image",
        "manage/tracks/103/image",
      ]);
    });

    test("compares against the chosen cover when it's a track's art", async () => {
      const images = await uploadWithPictures([A, A, B], B);

      expect(images.map(({ endpoint }) => endpoint).sort()).toEqual([
        "manage/tracks/101/image",
        "manage/tracks/102/image",
      ]);
    });

    test("treats a separate cover and the shared art both as album art", async () => {
      const images = await uploadWithPictures([A, A, B], C);

      expect(images.map(({ endpoint }) => endpoint)).toEqual([
        "manage/tracks/103/image",
      ]);
    });

    test("gives every track its own art when all differ from a separate cover", async () => {
      const images = await uploadWithPictures([A, B], C);

      expect(images.map(({ endpoint }) => endpoint).sort()).toEqual([
        "manage/tracks/101/image",
        "manage/tracks/102/image",
      ]);
    });

    test("uploads no track image for a single track", async () => {
      expect(await uploadWithPictures([A], D)).toEqual([]);
    });

    test("uploads no track images without an album cover", async () => {
      expect(await uploadWithPictures([A, B])).toEqual([]);
    });

    test("treats the first of equally common art as album art", async () => {
      const images = await uploadWithPictures([A, A, B, B], C);

      expect(images.map(({ endpoint }) => endpoint).sort()).toEqual([
        "manage/tracks/103/image",
        "manage/tracks/104/image",
      ]);
    });

    test("still uploads the tracks when artwork can't be compared", async () => {
      vi.stubGlobal("crypto", {});
      try {
        expect(await uploadWithPictures([A, B], C)).toEqual([]);
      } finally {
        vi.unstubAllGlobals();
      }
    });
  });
});
