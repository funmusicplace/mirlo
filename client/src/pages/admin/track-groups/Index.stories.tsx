import type { Meta, StoryObj } from "@storybook/react";
import { expect, within } from "@storybook/test";

import { adminListHandler } from "../../../showcase/admin/adminListHandler";
import { RELEASES } from "../../../showcase/shared/fixtures";

import AdminTrackGroups from "./Index";

const TRACK_GROUPS = Object.values(RELEASES);

/** The admin releases list, with public and manage links on each row */
const meta = {
  title: "Admin/TrackGroups",
  component: AdminTrackGroups,
  parameters: {
    msw: {
      handlers: {
        adminTrackGroups: adminListHandler(
          "*/v1/admin/trackGroups",
          TRACK_GROUPS,
          { title: (tg) => tg.title, artistName: (tg) => tg.artist?.name }
        ),
      },
    },
  },
} satisfies Meta<typeof AdminTrackGroups>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findAllByRole("link", { name: /manage page/i })
    ).toHaveLength(TRACK_GROUPS.length);
  },
};
