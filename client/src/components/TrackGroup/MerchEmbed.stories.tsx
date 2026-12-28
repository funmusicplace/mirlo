import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, within } from "@storybook/test";

import { MERCH_TOTE } from "../../showcase/artistPage/artistPageData";
import { authAs } from "../../showcase/shared/helpers";

import { MerchEmbed } from "./TrackGroupEmbed";

/**
 * The "Embed or share merch" button on a merch page. It opens the merch
 * link and the iframe code for the merch widget.
 */
const meta = {
  title: "Features/Embeds/MerchEmbed",
  component: MerchEmbed,
  args: { merch: MERCH_TOTE },
  parameters: {
    layout: "centered",
    msw: { handlers: { auth: authAs(null) } },
  },
} satisfies Meta<typeof MerchEmbed>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The share icon button, closed */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByTitle(/embed or share merch/i);
  },
};

/** The picker open, with the merch widget iframe code */
export const PickerOpen: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(
      await within(canvasElement).findByTitle(/embed or share merch/i)
    );
    const modal = within(document.body);
    await expect(
      await modal.findByText(new RegExp(`/widget/merch/${MERCH_TOTE.id}`))
    ).toBeInTheDocument();
    await expect(
      modal.getByText(/embed this merch in another website/i)
    ).toBeInTheDocument();
  },
};
