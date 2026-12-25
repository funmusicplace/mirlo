import type { Meta, StoryObj } from "@storybook/react";
import { expect, within } from "@storybook/test";
import { reactRouterParameters } from "storybook-addon-remix-react-router";

import { searchHandlers } from "../../showcase/search/searchHandlers";
import { authAs } from "../../showcase/shared/helpers";

import Index from "./Index";

const at = (searchParams: Record<string, string>) =>
  reactRouterParameters({
    location: { searchParams },
    routing: { path: "/search" },
  });

/** The full search page, with the same filters as the header pop-up */
const meta = {
  title: "Features/Search/Page",
  component: Index,
  parameters: {
    layout: "fullscreen",
    msw: { handlers: { auth: authAs(null), search: searchHandlers } },
    reactRouter: at({ search: "tide" }),
  },
} satisfies Meta<typeof Index>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every kind of result */
export const AllResults: Story = {};

/** Only artists, narrowed to those offering subscriptions */
export const ArtistsWithSubscriptions: Story = {
  parameters: {
    reactRouter: at({
      search: "tide",
      kind: "artist",
      profile: "subscriptions",
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Lumen Tide")).toBeVisible();
    await expect(canvas.queryByText("Tidewater")).toBeNull();
    await expect(canvas.queryByText("Press Tidal Hours")).toBeNull();
  },
};

/** Only labels, narrowed to those running a fundraiser */
export const LabelsWithFundraiser: Story = {
  parameters: {
    reactRouter: at({ search: "tide", kind: "label", profile: "fundraiser" }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Tidal Records")).toBeVisible();
    await expect(canvas.queryByText("Low Tide Label")).toBeNull();
  },
};
