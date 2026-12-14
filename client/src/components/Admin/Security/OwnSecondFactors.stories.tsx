import type { Meta, StoryObj } from "@storybook/react";
import { expect, within } from "@storybook/test";

import {
  mfaHandlers,
  mfaStatus,
  SECURITY_KEY,
  VERIFIED_ADMIN,
} from "../../../../.storybook/mfaHandlers";

import OwnSecondFactors from "./OwnSecondFactors";

const handlers = (overrides: Parameters<typeof mfaStatus>[0]) =>
  mfaHandlers(
    mfaStatus({
      verified: true,
      secondFactorRequired: true,
      verifiedUntil: "2026-12-18T00:00:00.000Z",
      hasFactors: true,
      totpEnabled: true,
      recoveryCodesRemaining: 8,
      securityKeys: [SECURITY_KEY],
      ...overrides,
    }),
    VERIFIED_ADMIN
  );

/** Account → Security, for admins: their own second factors */
const meta = {
  title: "Features/Admin/Security/OwnFactors",
  component: OwnSecondFactors,
  parameters: { msw: { handlers: handlers({}) } },
} satisfies Meta<typeof OwnSecondFactors>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Factors: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText("YubiKey");
    await expect(canvas.queryByRole("switch")).toBeNull();
  },
};

/** Requirement off, but the admin has factors and hasn't verified lately: verify before managing them */
export const VerifyBeforeManaging: Story = {
  parameters: {
    msw: {
      handlers: handlers({
        verified: false,
        secondFactorRequired: false,
        verifiedUntil: null,
      }),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(/Verify with one of your second factors/);
    await expect(canvas.queryByText("YubiKey")).toBeNull();
  },
};

/** No factors yet: set one up with just the password */
export const NoFactorsYet: Story = {
  parameters: {
    msw: {
      handlers: handlers({
        verified: false,
        secondFactorRequired: false,
        verifiedUntil: null,
        hasFactors: false,
        totpEnabled: false,
        recoveryCodesRemaining: 0,
        securityKeys: [],
      }),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole("button", { name: "Add security key" });
  },
};
