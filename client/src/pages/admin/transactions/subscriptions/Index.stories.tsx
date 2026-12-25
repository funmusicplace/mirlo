import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, waitFor, within } from "@storybook/test";

import { adminListHandler } from "../../../../showcase/admin/adminListHandler";
import {
  FULL_ARTIST,
  TIERS,
} from "../../../../showcase/artistPage/artistPageData";

import AdminSubscriptions from "./Index";

const subscription = (userId: number, email: string, amount: number) => ({
  userId,
  amount,
  artistSubscriptionTierId: TIERS[1].id,
  user: { id: userId, email },
  artistSubscriptionTier: {
    ...TIERS[1],
    artist: { ...FULL_ARTIST, user: { currency: "usd" } },
  },
  artistUserSubscriptionCharges: [],
});

const SUBSCRIPTIONS = [
  subscription(11, "ada@example.com", 500),
  subscription(12, "theo@example.com", 1000),
];

/** The admin subscriptions list, searchable by subscriber and artist */
const meta = {
  title: "Admin/Subscriptions",
  component: AdminSubscriptions,
  parameters: {
    msw: {
      handlers: {
        adminSubscriptions: adminListHandler(
          "*/v1/admin/subscriptions",
          SUBSCRIPTIONS,
          {
            email: (s) => s.user.email,
            artistName: (s) => s.artistSubscriptionTier.artist.name,
          }
        ),
      },
    },
  },
} satisfies Meta<typeof AdminSubscriptions>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Searching by subscriber email */
export const SearchByEmail: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(/theo@example\.com/);
    await userEvent.type(canvas.getByLabelText("email"), "ada@");
    await userEvent.click(canvas.getByRole("button", { name: "Filter" }));
    await waitFor(() =>
      expect(canvas.queryByText(/theo@example\.com/)).not.toBeInTheDocument()
    );
    await expect(canvas.getByText(/ada@example\.com/)).toBeVisible();
  },
};
