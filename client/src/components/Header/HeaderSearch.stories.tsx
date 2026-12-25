import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, within } from "@storybook/test";

import { searchHandlers } from "../../showcase/search/searchHandlers";
import { authAs } from "../../showcase/shared/helpers";

import HeaderSearch from "./HeaderSearch";

const openAndSearch = async (canvasElement: HTMLElement, text: string) => {
  await userEvent.click(
    within(canvasElement).getByRole("button", { name: /search music/i })
  );
  const body = within(document.body);
  await userEvent.type(body.getByRole("searchbox"), text);
  return body;
};

/** The header's search pop-up */
const meta = {
  title: "UI/HeaderSearch",
  component: HeaderSearch,
  parameters: {
    layout: "fullscreen",
    msw: { handlers: { auth: authAs(null), search: searchHandlers } },
  },
} satisfies Meta<typeof HeaderSearch>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Searching everything: each kind of result in its own section */
export const AllResults: Story = {
  play: async ({ canvasElement }) => {
    const body = await openAndSearch(canvasElement, "tide");
    await expect(
      await body.findByRole("option", { name: /Press Tidal Hours/ })
    ).toBeVisible();
    await expect(
      body.queryByRole("radio", { name: "With subscriptions" })
    ).toBeNull();
  },
};

/** Artists, narrowed to those offering subscriptions */
export const ArtistsWithSubscriptions: Story = {
  play: async ({ canvasElement }) => {
    const body = await openAndSearch(canvasElement, "tide");
    await userEvent.click(body.getByRole("radio", { name: "Artists" }));
    await userEvent.click(
      body.getByRole("radio", { name: "With subscriptions" })
    );
    await expect(
      await body.findByRole("option", { name: "Lumen Tide" })
    ).toBeVisible();
    await expect(body.queryByRole("option", { name: "Tidewater" })).toBeNull();
  },
};

/** Labels, narrowed to those running a fundraiser */
export const LabelsWithFundraiser: Story = {
  play: async ({ canvasElement }) => {
    const body = await openAndSearch(canvasElement, "tide");
    await userEvent.click(body.getByRole("radio", { name: "Labels" }));
    await userEvent.click(body.getByRole("radio", { name: "Has fundraiser" }));
    await expect(
      await body.findByRole("option", { name: "Tidal Records" })
    ).toBeVisible();
    await expect(
      body.queryByRole("option", { name: "Low Tide Label" })
    ).toBeNull();
  },
};
