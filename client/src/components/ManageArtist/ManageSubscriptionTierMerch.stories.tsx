import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, waitFor, within } from "@storybook/test";
import { http, HttpResponse } from "msw";

import { MERCH, MERCH_TOTE } from "../../showcase/artistPage/artistPageData";
import { SHOWCASE_ARTIST } from "../../showcase/shared/fixtures";
import { TIDE_POOL_TIER } from "../../showcase/subscriptions/subscriptionsFixtures";

import ManageSubscriptionTierMerch from "./ManageSubscriptionTierMerch";

let added: { merchId?: string } | undefined;

/**
 * The merch picker on the subscription tier form. New subscribers get one
 * order for each picked item. Merch with options can't be picked, and the
 * tier has to collect addresses first.
 */
const meta = {
  title: "Features/Subscriptions/ManageSubscriptionTierMerch",
  component: ManageSubscriptionTierMerch,
  args: {
    tier: { ...TIDE_POOL_TIER, collectAddress: true, merch: [] },
    artistId: SHOWCASE_ARTIST.id,
    reload: () => {},
  },
  parameters: {
    msw: {
      handlers: {
        merch: http.get("*/v1/manage/artists/:artistId/merch", () =>
          HttpResponse.json({ results: MERCH })
        ),
        add: http.post(
          "*/v1/manage/artists/:artistId/subscriptionTiers/:tierId/merch",
          async ({ request }) => {
            added = (await request.json()) as { merchId?: string };
            return HttpResponse.json({ result: added });
          }
        ),
      },
    },
  },
} satisfies Meta<typeof ManageSubscriptionTierMerch>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The tee and the vinyl have options, so only the tote and poster can be picked */
export const Default: Story = {};

export const NeedsAddress: Story = {
  args: { tier: { ...TIDE_POOL_TIER, collectAddress: false } },
};

export const AddMerch: Story = {
  play: async ({ canvasElement }) => {
    added = undefined;
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole("checkbox", {
        name: new RegExp(MERCH_TOTE.title),
      })
    );
    await waitFor(() => expect(added).toEqual({ merchId: MERCH_TOTE.id }));
  },
};
