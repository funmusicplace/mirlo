import type { Meta, StoryObj } from "@storybook/react";
import { expect, within } from "@storybook/test";
import Button from "components/common/Button";
import {
  FULL_ARTIST,
  TIDAL_HOURS,
  publicArtistHandlers,
} from "showcase/artistPage/artistPageData";
import { COVERS } from "showcase/shared/fixtures";
import { authAs } from "showcase/shared/helpers";
import { reactRouterParameters } from "storybook-addon-remix-react-router";

import SingleTrackHero from "./SingleTrackHero";

const RELEASE: TrackGroup = {
  ...TIDAL_HOURS,
  coverImageAlt: "Blue waves under a pale sky",
};
const [LOW_WATER] = RELEASE.tracks;

/**
 * The title, large cover and actions at the top of a track's page and of a
 * one-track release's page.
 */
const meta = {
  title: "Features/Releases/Release page/SingleTrackHero",
  component: SingleTrackHero,
  args: {
    trackGroup: RELEASE,
    track: LOW_WATER,
    title: LOW_WATER.title ?? "",
    secondaryActions: <Button size="compact">Share</Button>,
  },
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
} satisfies Meta<typeof SingleTrackHero>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A track without its own image shows the release cover. */
export const ReleaseCover: Story = {
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByRole("img", {
        name: RELEASE.coverImageAlt,
      })
    ).toHaveAttribute("src", COVERS.tidal.sizes[960]);
  },
};

/** A track with its own image shows it instead of the release cover. */
export const OwnImage: Story = {
  args: { track: { ...LOW_WATER, image: COVERS.ember } },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByAltText("Artwork for Low Water")
    ).toHaveAttribute("src", COVERS.ember.sizes[960]);
  },
};

/** On a one-track release's page the release cover wins. */
export const SingleRelease: Story = {
  args: {
    track: { ...LOW_WATER, image: COVERS.ember },
    title: RELEASE.title ?? "",
    subtitle: LOW_WATER.title,
    isSingleRelease: true,
  },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByRole("img", {
        name: RELEASE.coverImageAlt,
      })
    ).toBeInTheDocument();
  },
};

/** With a buy button, the other actions sit in a row under the cover. */
export const WithPrimaryAction: Story = {
  args: { primaryAction: <Button>Buy</Button> },
};
