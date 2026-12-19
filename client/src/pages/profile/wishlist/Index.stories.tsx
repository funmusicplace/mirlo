import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, waitFor, within } from "@storybook/test";
import { http, HttpResponse } from "msw";

import {
  merchImageFixture,
  MERCH_EXAMPLE,
  USER_EXAMPLE,
} from "../../../../test/mocks";
import { RELEASES, SHOWCASE_ARTIST } from "../../../showcase/shared/fixtures";
import { authAs } from "../../../showcase/shared/helpers";

import Wishlist from "./Index";

const tidalTrack = RELEASES.tidal.tracks[1];

const toteBag: Merch = {
  ...MERCH_EXAMPLE,
  id: "8b0d5a6e-0000-4000-8000-0000000000a1",
  artistId: SHOWCASE_ARTIST.id,
  artist: SHOWCASE_ARTIST,
  title: "Tide Chart Tote Bag",
  urlSlug: "tide-chart-tote-bag",
  images: [
    merchImageFixture(
      "merch-tote.svg",
      0,
      "8b0d5a6e-0000-4000-8000-0000000000a1"
    ),
  ],
};

const vinyl: Merch = {
  ...toteBag,
  id: "8b0d5a6e-0000-4000-8000-0000000000a2",
  title: "Tidal Hours on vinyl",
  urlSlug: "tidal-hours-vinyl",
  images: [
    merchImageFixture(
      "merch-vinyl.png",
      0,
      "8b0d5a6e-0000-4000-8000-0000000000a2"
    ),
  ],
};

const item = (
  id: number,
  target: { trackGroup: TrackGroup } | { track: Track } | { merch: Merch }
): UserWishlistItem => ({
  id,
  userId: USER_EXAMPLE.id,
  createdAt: "2026-12-01T00:00:00Z",
  trackGroupId: "trackGroup" in target ? target.trackGroup.id : null,
  trackGroup: "trackGroup" in target ? target.trackGroup : null,
  trackId: "track" in target ? target.track.id : null,
  track: "track" in target ? target.track : null,
  merchId: "merch" in target ? target.merch.id : null,
  merch: "merch" in target ? target.merch : null,
});

const WISHLIST: UserWishlistItem[] = [
  item(1, { merch: toteBag }),
  item(2, { trackGroup: RELEASES.moss }),
  item(3, { track: { ...tidalTrack, trackGroup: RELEASES.tidal } }),
  item(4, { merch: vinyl }),
  item(5, { trackGroup: RELEASES.dusk }),
];

const fan = (items: UserWishlistItem[]): LoggedInUser => ({
  ...USER_EXAMPLE,
  artists: [],
  wishlist: items.map((w) => ({
    trackGroupId: w.trackGroupId,
    trackId: w.trackId,
    merchId: w.merchId,
  })),
});

const wishlistHandlers = (items: UserWishlistItem[]) => ({
  auth: authAs(fan(items)),
  wishlist: [
    http.get("*/v1/users/:userId/wishlist", ({ request }) => {
      const type = new URL(request.url).searchParams.get("type");
      const results = type
        ? items.filter(
            (w) =>
              w[`${type}Id` as keyof UserWishlistItem] ||
              (type === "track" && w.trackGroup?.tracks?.length === 1)
          )
        : items;
      return HttpResponse.json({ results });
    }),
  ],
});

/**
 * A listener's wishlist at /profile/wishlist: releases, single tracks and
 * merch they've hearted, newest first, with a filter for each kind.
 */
const meta = {
  title: "Pages/Wishlist",
  component: Wishlist,
  parameters: {
    msw: { handlers: wishlistHandlers(WISHLIST) },
  },
} satisfies Meta<typeof Wishlist>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Releases, tracks and merch together */
export const Everything: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(toteBag.title)).toBeInTheDocument();
    await expect(canvas.getByText("Moss Choir")).toBeInTheDocument();
    await expect(canvas.getByText("Harbour Lights")).toBeInTheDocument();
  },
};

/** The Merch filter leaves only the merch */
export const MerchOnly: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(toteBag.title);
    await userEvent.click(canvas.getByRole("radio", { name: "Merch" }));
    await waitFor(() =>
      expect(canvas.queryByText("Moss Choir")).not.toBeInTheDocument()
    );
    await expect(canvas.getByText(vinyl.title)).toBeInTheDocument();
    await expect(canvas.queryByText("Harbour Lights")).not.toBeInTheDocument();
  },
};

/** The Tracks filter shows hearted tracks and single-track releases */
export const TracksOnly: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(toteBag.title);
    await userEvent.click(canvas.getByRole("radio", { name: "Tracks" }));
    await waitFor(() =>
      expect(canvas.queryByText(toteBag.title)).not.toBeInTheDocument()
    );
    await expect(canvas.getByText("Harbour Lights")).toBeInTheDocument();
  },
};

/** Nothing hearted yet */
export const Empty: Story = {
  parameters: { msw: { handlers: wishlistHandlers([]) } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText(
        "There's nothing in your wishlist yet, browse the site!"
      )
    ).toBeInTheDocument();
  },
};
