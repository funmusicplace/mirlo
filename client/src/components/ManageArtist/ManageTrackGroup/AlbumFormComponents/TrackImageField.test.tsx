import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

const { uploadFile, deleteRequest } = vi.hoisted(() => ({
  uploadFile: vi.fn(),
  deleteRequest: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { title?: string }) =>
      opts?.title ? `${key} ${opts.title}` : key,
  }),
}));
vi.mock("services/api", () => ({
  default: { uploadFile, delete: deleteRequest },
}));
vi.mock("../../UploadImageField", () => ({
  default: ({ imageUrl, alt, upload, remove }: any) => (
    <div>
      {imageUrl && <img src={imageUrl} alt={alt} />}
      <button onClick={() => upload(new File(["x"], "art.png"))}>upload</button>
      <button onClick={remove}>remove</button>
    </div>
  ),
}));

import TrackImageField from "./TrackImageField";

const track = (image?: Track["image"]) =>
  ({ id: 3, title: "Song", image }) as Track;

describe("TrackImageField", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    uploadFile.mockResolvedValue({ result: { jobId: "1" } });
  });

  test("shows the track's own image", () => {
    render(
      <TrackImageField
        track={track({ sizes: { 600: "https://img/x600" }, updatedAt: "u" })}
        reload={vi.fn()}
      />
    );
    expect(screen.getByAltText("trackImageAlt Song")).toHaveAttribute(
      "src",
      "https://img/x600?updatedAt=u"
    );
  });

  test("shows nothing when the track has no image", () => {
    render(<TrackImageField track={track(null)} reload={vi.fn()} />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  test("uploads to and removes from the track's image endpoint", async () => {
    const reload = vi.fn();
    render(<TrackImageField track={track(null)} reload={reload} />);

    await userEvent.click(screen.getByText("upload"));
    expect(uploadFile).toHaveBeenCalledWith("manage/tracks/3/image", [
      expect.any(File),
    ]);

    await userEvent.click(screen.getByText("remove"));
    expect(deleteRequest).toHaveBeenCalledWith("manage/tracks/3/image");
    expect(reload).toHaveBeenCalled();
  });
});
