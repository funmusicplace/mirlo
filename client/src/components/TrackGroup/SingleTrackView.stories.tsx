import type { Meta, StoryObj } from "@storybook/react";
import { expect, within } from "@storybook/test";
import {
  FULL_ARTIST,
  TIDAL_HOURS,
  publicArtistHandlers,
} from "showcase/artistPage/artistPageData";
import { COVERS } from "showcase/shared/fixtures";
import { authAs } from "showcase/shared/helpers";
import { reactRouterParameters } from "storybook-addon-remix-react-router";

import SingleTrackView from "./SingleTrackView";

const RELEASE: TrackGroup = {
  ...TIDAL_HOURS,
  coverImageAlt: "Blue waves under a pale sky",
};
const [LOW_WATER] = RELEASE.tracks;

const SINGLE: TrackGroup = {
  ...RELEASE,
  title: "Low Water",
  tracks: [{ ...LOW_WATER, image: COVERS.ember }],
};

/**
 * A track's own page, and the page of a release with only one track. Both
 * show the track's details beside a large cover.
 */
const meta = {
  title: "Features/Releases/Release page/SingleTrackView",
  component: SingleTrackView,
  args: { trackGroup: RELEASE, track: LOW_WATER, artist: FULL_ARTIST },
  parameters: {
    layout: "padded",
    msw: {
      handlers: {
        auth: authAs(null),
        artist: publicArtistHandlers(FULL_ARTIST),
      },
    },
    reactRouter: reactRouterParameters({
      location: {
        pathParams: {
          artistId: "lumen-tide",
          trackGroupId: "tidal-hours",
          trackId: String(LOW_WATER.id),
        },
      },
      routing: { path: "/:artistId/release/:trackGroupId/tracks/:trackId" },
    }),
  },
} satisfies Meta<typeof SingleTrackView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A track without its own image shows the release cover. */
export const TrackPage: Story = {
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByRole("img", {
        name: RELEASE.coverImageAlt,
      })
    ).toHaveAttribute("src", COVERS.tidal.sizes[960]);
  },
};

/** A track with its own image shows it instead of the release cover. */
export const TrackPageWithOwnImage: Story = {
  args: { track: { ...LOW_WATER, image: COVERS.ember } },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByAltText("Artwork for Low Water")
    ).toHaveAttribute("src", COVERS.ember.sizes[960]);
  },
};

/**
 * The page of a one-track release is the release's page, so it keeps the
 * release cover even when the track has its own image.
 */
export const SingleRelease: Story = {
  args: {
    trackGroup: SINGLE,
    track: SINGLE.tracks[0],
    isSingleRelease: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole("heading", { name: "Low Water" });
    await expect(
      canvas.queryByAltText("Artwork for Low Water")
    ).not.toBeInTheDocument();
  },
};
