import type { Meta, StoryObj } from "@storybook/react";
import { expect, within } from "@storybook/test";
import { LISTENER, releaseGrid } from "components/YearGrid/yearGridFixtures";
import { http, HttpResponse } from "msw";

import { THEMES, withTheme } from "../../../showcase/artistPage/artistPageData";
import { AppFrame, appRouting } from "../../../showcase/shared/AppFrame";
import { authAs } from "../../../showcase/shared/helpers";
import { FAN } from "../../../showcase/subscriptions/subscriptionsFixtures";

import ProfileYearGrid from "./Index";

const handlersFor = (
  profile: Artist,
  grid: YearGrid | null = releaseGrid(7)
) => ({
  auth: authAs(null),
  profile: [
    http.get("*/v1/artists/:artistSlug", () =>
      HttpResponse.json({ result: profile })
    ),
  ],
  grid: [
    http.get("*/v1/profiles/:profileSlug/grid/year/:year", () =>
      grid
        ? HttpResponse.json({ result: grid })
        : HttpResponse.json({ error: "Grid not found" }, { status: 404 })
    ),
  ],
});

/**
 * A listener's published year grid at `/:slug/:year`, as anyone sees it:
 * the card in the profile's colours, with Share and "Make your own" below.
 */
const meta = {
  title: "Features/ListenerProfile/Public page",
  component: AppFrame,
  parameters: {
    layout: "fullscreen",
    msw: { handlers: handlersFor(LISTENER) },
    reactRouter: appRouting("/robin/2026", [
      { path: ":artistId/:year", element: <ProfileYearGrid /> },
    ]),
  },
} satisfies Meta<typeof AppFrame>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Published: Story = {
  parameters: {
    msw: {
      handlers: {
        ...handlersFor(LISTENER),
        auth: authAs({ ...FAN, featureFlags: ["yearGrid"] }),
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText("My 2026 in music")
    ).toBeInTheDocument();
    await expect(
      await canvas.findByRole("link", { name: "Make your own" })
    ).toHaveAttribute("href", "/profile/year/2026");
  },
};

/** Without the yearGrid feature flag, e.g. logged out, there is no "Make your own" */
export const WithoutFeatureFlag: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText("My 2026 in music")
    ).toBeInTheDocument();
    await expect(
      canvas.queryByRole("link", { name: "Make your own" })
    ).not.toBeInTheDocument();
  },
};

export const CustomHeadline: Story = {
  parameters: {
    msw: {
      handlers: handlersFor(LISTENER, {
        ...releaseGrid(12),
        headline: "Tapes, tides and a lot of moss",
        description:
          "Mostly tapes from the coast, and one record I played every morning.",
      }),
    },
  },
};

export const DarkColours: Story = {
  parameters: {
    msw: { handlers: handlersFor(withTheme(LISTENER, THEMES.ember)) },
  },
};

export const OnPhone: Story = {
  parameters: { viewport: { defaultViewport: "mobile1" } },
};

/** The grid isn't published, or the year has none */
export const NotPublished: Story = {
  parameters: { msw: { handlers: handlersFor(LISTENER, null) } },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText("404")
    ).toBeInTheDocument();
  },
};
