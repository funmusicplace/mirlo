import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, within } from "@storybook/test";

import {
  ADMIN_NEEDING_VERIFICATION,
  mfaHandlers,
  mfaStatus,
  SECURITY_KEY,
  withoutWebAuthn,
} from "../../../../.storybook/mfaHandlers";

import AdminOnly from "./AdminOnly";

const handlers = (overrides: Parameters<typeof mfaStatus>[0] = {}) =>
  mfaHandlers(mfaStatus(overrides), ADMIN_NEEDING_VERIFICATION);

/**
 * What an admin sees on any admin page until their session is verified with
 * a second factor, or the instance has chosen not to require one.
 */
const meta = {
  title: "Features/Admin/VerificationGate",
  component: AdminOnly,
  args: { children: <p>Admin tools</p> },
  parameters: { layout: "fullscreen", msw: { handlers: handlers() } },
} satisfies Meta<typeof AdminOnly>;

export default meta;
type Story = StoryObj<typeof meta>;

/** No admin has a second factor yet, so the first one decides for the instance */
export const Question: Story = {
  parameters: {
    msw: { handlers: handlers({ canDecideRequirement: true }) },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole("heading", {
      level: 1,
      name: "Require two-factor authentication for admins?",
    });
    await expect(canvas.queryByText("Verify it's you")).toBeNull();
  },
};

/** Answering yes saves nothing and goes straight to setting up a factor */
export const AfterYes: Story = {
  parameters: Question.parameters,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole("button", { name: "Yes, require it" })
    );
    await expect(
      canvas.getByRole("heading", { name: "Verify it's you" })
    ).toHaveFocus();
  },
};

/** The requirement is on and this admin has no factor yet */
export const SetUp: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(/Set up a security key, passkey or authenticator/);
  },
};

export const Verify: Story = {
  parameters: {
    msw: {
      handlers: handlers({
        hasFactors: true,
        totpEnabled: true,
        recoveryCodesRemaining: 10,
        securityKeys: [SECURITY_KEY],
      }),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole("button", {
      name: "Verify with security key or passkey",
    });
    await expect(canvas.getByLabelText("6-digit code")).toBeInTheDocument();
  },
};

/** Only security keys, on a browser that can't use them: a recovery code is the way in */
export const VerifyWithoutWebAuthn: Story = {
  parameters: {
    msw: {
      handlers: handlers({
        hasFactors: true,
        recoveryCodesRemaining: 10,
        securityKeys: [SECURITY_KEY],
      }),
    },
  },
  beforeEach: withoutWebAuthn,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(/one of your recovery codes/);
    await expect(
      canvas.getByRole("button", {
        name: "Verify with security key or passkey",
      })
    ).toBeDisabled();
  },
};

/** The site is open on another address than the one keys are registered for */
export const VerifyOnOtherOrigin: Story = {
  parameters: {
    msw: {
      handlers: handlers({
        hasFactors: true,
        recoveryCodesRemaining: 10,
        securityKeys: [SECURITY_KEY],
        webauthnOrigin: "https://mirlo.example",
      }),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(/verifying with one will probably fail/);
  },
};

export const SetUpWithoutWebAuthn: Story = {
  beforeEach: withoutWebAuthn,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(/Use an authenticator app instead/);
  },
};
