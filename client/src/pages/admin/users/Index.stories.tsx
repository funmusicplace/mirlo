import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, waitFor, within } from "@storybook/test";

import { adminListHandler } from "../../../showcase/admin/adminListHandler";
import { FULL_ARTIST } from "../../../showcase/artistPage/artistPageData";

import AdminUsers from "./Index";

const USERS = [
  {
    id: 1,
    name: "Ada Rivers",
    email: "ada@example.com",
    createdAt: "2026-03-02T00:00:00Z",
    artists: [FULL_ARTIST],
  },
  {
    id: 2,
    name: "Theo Marsh",
    email: "theo@example.com",
    createdAt: "2026-05-14T00:00:00Z",
    artists: [],
  },
];

/** The admin users list, searchable by name and email */
const meta = {
  title: "Admin/Users",
  component: AdminUsers,
  parameters: {
    msw: {
      handlers: {
        adminUsers: adminListHandler("*/v1/admin/users", USERS, {
          name: (u) => u.name,
          email: (u) => u.email,
        }),
      },
    },
  },
} satisfies Meta<typeof AdminUsers>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** One click on Filter searches by email */
export const SearchByEmail: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText("theo@example.com");
    await userEvent.type(canvas.getByLabelText("email"), "ada@");
    await userEvent.click(canvas.getByRole("button", { name: "Filter" }));
    await waitFor(() =>
      expect(canvas.queryByText("theo@example.com")).not.toBeInTheDocument()
    );
    await expect(canvas.getByText("ada@example.com")).toBeVisible();
  },
};
