import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, within } from "@storybook/test";

import {
  mfaHandlers,
  mfaStatus,
  SECURITY_KEY,
  VERIFIED_ADMIN,
} from "../../../../.storybook/mfaHandlers";

import SecondFactorRequirementSettings from "./SecondFactorRequirementSettings";

const handlers = (secondFactorRequired: boolean, verified = true) =>
  mfaHandlers(
    mfaStatus({
      verified,
      secondFactorRequired,
      verifiedUntil: verified ? "2026-12-18T00:00:00.000Z" : null,
      hasFactors: true,
      totpEnabled: true,
      recoveryCodesRemaining: 8,
      securityKeys: [SECURITY_KEY],
    }),
    VERIFIED_ADMIN
  );

/** Admin → Settings → Security: the instance-wide requirement */
const meta = {
  title: "Features/Admin/Security/Requirement",
  component: SecondFactorRequirementSettings,
  parameters: { msw: { handlers: handlers(true) } },
} satisfies Meta<typeof SecondFactorRequirementSettings>;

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
