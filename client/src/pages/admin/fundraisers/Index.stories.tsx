import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, waitFor, within } from "@storybook/test";

import { adminListHandler } from "../../../showcase/admin/adminListHandler";
import { makeFundraiser } from "../../../showcase/fundraisers/fundraiserFixtures";
import { RELEASES } from "../../../showcase/shared/fixtures";

import AdminFundraisers from "./Index";

const artist = { ...RELEASES.tidal.artist, user: { currency: "usd" } };

const VINYL = {
  ...makeFundraiser({ daysLeft: 12 }),
  name: "Press Tidal Hours on vinyl",
  artist,
};
const VAN = {
  ...makeFundraiser({ daysLeft: -3, status: "SUCCESSFUL" }),
  id: 32,
  name: "Buy a tour van",
  goalAmount: 1200000,
  artist,
};

/**
 * The admin fundraisers list: every artist's fundraisers, searchable by name
 * or artist name, with links to each one's public and manage pages.
 */
const meta = {
  title: "Admin/Fundraisers",
  component: AdminFundraisers,
  parameters: {
    msw: {
      handlers: {
        adminFundraisers: adminListHandler(
          "*/v1/admin/fundraisers",
          [VINYL, VAN],
          {
            name: (f) => f.name,
            artistName: (f) => f.artist.name,
          }
        ),
      },
    },
  },
} satisfies Meta<typeof AdminFundraisers>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Searching by name narrows the list on the first click */
export const SearchByName: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(VAN.name);
    await userEvent.type(
      canvas.getByRole("textbox", { name: /^name$/i }),
      "van"
    );
    await userEvent.click(canvas.getByRole("button", { name: /filter/i }));
    await waitFor(() =>
      expect(canvas.queryByText(VINYL.name)).not.toBeInTheDocument()
    );
    await expect(canvas.getByText(VAN.name)).toBeVisible();
  },
};
