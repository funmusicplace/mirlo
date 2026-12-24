import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, waitFor, within } from "@storybook/test";

import { adminListHandler } from "../../../showcase/admin/adminListHandler";
import {
  MERCH_POSTER,
  MERCH_TOTE,
  MERCH_TSHIRT,
} from "../../../showcase/artistPage/artistPageData";

import AdminMerch from "./Index";

const ALL_MERCH = [MERCH_TSHIRT, MERCH_TOTE, MERCH_POSTER];

/**
 * The admin merch list: every artist's merch, searchable by title or artist
 * name, with links to each item's public and manage pages.
 */
const meta = {
  title: "Admin/Merch",
  component: AdminMerch,
  parameters: {
    msw: {
      handlers: {
        adminMerch: adminListHandler("*/v1/admin/merch", ALL_MERCH, {
          title: (m) => m.title,
          artistName: (m) => m.artist?.name,
        }),
      },
    },
  },
} satisfies Meta<typeof AdminMerch>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Searching by title narrows the list on the first click */
export const SearchByTitle: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(MERCH_TOTE.title);
    await userEvent.type(
      canvas.getByRole("textbox", { name: /title/i }),
      "tote"
    );
    await userEvent.click(canvas.getByRole("button", { name: /filter/i }));
    await waitFor(() =>
      expect(canvas.queryByText(MERCH_TSHIRT.title)).not.toBeInTheDocument()
    );
    await expect(canvas.getByText(MERCH_TOTE.title)).toBeVisible();
  },
};
