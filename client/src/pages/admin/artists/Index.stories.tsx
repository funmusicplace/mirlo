import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, waitFor, within } from "@storybook/test";

import { adminListHandler } from "../../../showcase/admin/adminListHandler";
import { FULL_ARTIST } from "../../../showcase/artistPage/artistPageData";

import AdminArtists from "./Index";

const ARTISTS = [
  {
    ...FULL_ARTIST,
    type: "ARTIST",
    createdAt: "2026-03-02T00:00:00Z",
    user: { ...FULL_ARTIST.user, email: "lumen@example.com" },
  },
  {
    ...FULL_ARTIST,
    id: 77,
    name: "Saltmarsh Records",
    urlSlug: "saltmarsh-records",
    type: "LABEL",
    createdAt: "2026-06-20T00:00:00Z",
    user: { ...FULL_ARTIST.user, email: "label@example.com" },
  },
];

/**
 * The admin artists list. Each row links to the public, manage and admin
 * pages, and the list can be narrowed to artists or labels.
 */
const meta = {
  title: "Admin/Artists",
  component: AdminArtists,
  parameters: {
    msw: {
      handlers: {
        adminArtists: adminListHandler("*/v1/admin/artists", ARTISTS, {
          name: (a) => a.name,
          email: (a) => a.user.email,
          type: (a) => a.type,
        }),
      },
    },
  },
} satisfies Meta<typeof AdminArtists>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Only labels */
export const LabelsOnly: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(FULL_ARTIST.name);
    await userEvent.selectOptions(canvas.getByLabelText(/type/i), "LABEL");
    await userEvent.click(canvas.getByRole("button", { name: "Filter" }));
    await waitFor(() =>
      expect(canvas.queryByText(FULL_ARTIST.name)).not.toBeInTheDocument()
    );
    await expect(
      canvas.getAllByRole("link", { name: /manage page/i })
    ).toHaveLength(1);
  },
};
