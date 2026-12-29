import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, waitFor, within } from "@storybook/test";
import { http, HttpResponse } from "msw";

import {
  mfaHandlers,
  mfaStatus,
  VERIFIED_ADMIN,
} from "../../../../.storybook/mfaHandlers";

import Settings from "./Index";

const AI_NOTIFICATION = {
  name: "Content Policy Violation (AI)",
  text: "Your artist account has been disabled due to a violation of our Content Policy regarding AI-generated content.",
};

const makeSettings = (
  policyNotifications: PolicyNotification[]
): Partial<SettingsFromAPI> => ({
  isClosedToPublicArtistSignup: false,
  showQueueDashboard: false,
  terms: "Our terms.",
  privacyPolicy: "Our privacy policy.",
  cookiePolicy: "Our cookie policy.",
  contentPolicy: "Our content policy.",
  defconLevel: 0,
  settings: {
    platformPercent: 7,
    defaultCurrency: "usd",
    instanceCustomization: {
      title: "Nightjar",
      contactEmail: "hello@nightjar.test",
    },
    policyNotifications,
  },
});

let savedPayloads: { settings?: { policyNotifications?: unknown } }[] = [];

const findNotifications = async (canvasElement: HTMLElement) =>
  within(
    await within(canvasElement).findByRole("group", {
      name: "Policy notifications",
    })
  );

const settingsHandlers = (policyNotifications: PolicyNotification[]) => {
  const settings = makeSettings(policyNotifications);
  return [
    http.get("*/v1/admin/settings/fonts", () =>
      HttpResponse.json({ results: [] })
    ),
    http.get("*/v1/admin/settings/", () =>
      HttpResponse.json({ result: settings })
    ),
    http.post("*/v1/admin/settings", async ({ request }) => {
      const payload = (await request.json()) as (typeof savedPayloads)[number];
      savedPayloads.push(payload);
      return HttpResponse.json({
        result: { ...settings, settings: payload.settings },
      });
    }),
    http.get("*/v1/settings/featuredArtists", () =>
      HttpResponse.json({ result: [] })
    ),
    http.get("*/v1/settings/instanceArtist", () =>
      HttpResponse.json({ result: null })
    ),
  ];
};

const meta = {
  title: "Features/Admin/Settings",
  component: Settings,
  parameters: {
    layout: "fullscreen",
    msw: {
      handlers: {
        ...mfaHandlers(mfaStatus({ verified: true }), VERIFIED_ADMIN),
        settings: settingsHandlers([AI_NOTIFICATION]),
      },
    },
  },
  beforeEach: () => {
    savedPayloads = [];
  },
} satisfies Meta<typeof Settings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const notifications = await findNotifications(canvasElement);
    await expect(
      await notifications.findByRole("textbox", { name: "Name" })
    ).toHaveValue(AI_NOTIFICATION.name);
    await expect(
      notifications.getByRole("textbox", { name: "Message" })
    ).toHaveValue(AI_NOTIFICATION.text);
  },
};

export const NoPolicyNotifications: Story = {
  parameters: {
    msw: { handlers: { settings: settingsHandlers([]) } },
  },
  play: async ({ canvasElement }) => {
    const notifications = await findNotifications(canvasElement);
    await notifications.findByRole("button", {
      name: "Add policy notification",
    });
    await expect(
      notifications.queryByRole("textbox", { name: "Name" })
    ).not.toBeInTheDocument();
  },
};

export const AddPolicyNotification: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const notifications = await findNotifications(canvasElement);
    await notifications.findByDisplayValue(AI_NOTIFICATION.name);
    await userEvent.click(
      notifications.getByRole("button", { name: "Add policy notification" })
    );
    const names = notifications.getAllByRole("textbox", { name: "Name" });
    const messages = notifications.getAllByRole("textbox", { name: "Message" });
    await userEvent.type(names[1], "Spam");
    await userEvent.type(messages[1], "Your account was disabled for spam.");
    await userEvent.click(canvas.getAllByRole("button", { name: "Save" })[0]);

    await waitFor(() =>
      expect(savedPayloads.at(-1)?.settings?.policyNotifications).toEqual([
        AI_NOTIFICATION,
        { name: "Spam", text: "Your account was disabled for spam." },
      ])
    );
  },
};

export const RemovePolicyNotification: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const notifications = await findNotifications(canvasElement);
    await notifications.findByDisplayValue(AI_NOTIFICATION.name);
    await userEvent.click(
      notifications.getByRole("button", { name: "Remove" })
    );
    await userEvent.click(canvas.getAllByRole("button", { name: "Save" })[0]);

    await waitFor(() =>
      expect(savedPayloads.at(-1)?.settings?.policyNotifications).toEqual([])
    );
  },
};
