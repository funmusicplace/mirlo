import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, within } from "@storybook/test";

import {
  mfaHandlers,
  mfaStatus,
  SECURITY_KEY,
  VERIFIED_ADMIN,
} from "../../../../.storybook/mfaHandlers";

import Index from "./Index";

const handlers = (secondFactorRequired: boolean) =>
  mfaHandlers(
    mfaStatus({
      verified: true,
      secondFactorRequired,
      verifiedUntil: "2026-12-18T00:00:00.000Z",
      hasFactors: true,
      totpEnabled: true,
      recoveryCodesRemaining: 8,
      securityKeys: [SECURITY_KEY],
    }),
    VERIFIED_ADMIN
  );

/** Admin → Security: the instance-wide requirement and the admin's own factors */
const meta = {
  title: "Features/Admin/Security",
  component: Index,
  parameters: { layout: "fullscreen", msw: { handlers: handlers(true) } },
} satisfies Meta<typeof Index>;

export default meta;
type Story = StoryObj<typeof meta>;

export const RequirementOn: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("switch", {
        name: "Require two-factor authentication for admins",
      })
    ).toHaveAccessibleDescription(
      "Admins must verify with a second factor before using admin tools."
    );
  },
};

export const RequirementOff: Story = {
  parameters: { msw: { handlers: handlers(false) } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(/Admins can use admin tools with just their/);
  },
};

/** Turning the requirement back on asks first, since it can send admins to verify */
export const ConfirmTurningOn: Story = {
  parameters: RequirementOff.parameters,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole("switch", {
        name: "Require two-factor authentication for admins",
      })
    );
    await within(document.body).findByText(/Every admin, you included/);
  },
};
