import type { Meta, StoryObj } from "@storybook/react";
import { expect, fn, userEvent, waitFor, within } from "@storybook/test";
import { http, HttpResponse } from "msw";

import {
  FULL_ARTIST,
  MERCH_TOTE,
} from "../../../showcase/artistPage/artistPageData";

import MerchForm from "./MerchForm";

/**
 * The merch edit form. Like releases, merch has a minimum price and an
 * optional suggested price that buyers start from.
 */
const meta = {
  title: "Features/Merch/MerchForm",
  component: MerchForm,
  args: { merch: MERCH_TOTE, artist: FULL_ARTIST, reload: fn() },
  decorators: [
    (Story) => (
      <div className="w-[48rem] max-w-full">
        <Story />
      </div>
    ),
  ],
  parameters: {
    msw: {
      handlers: {
        itemTypes: http.get("*/v1/merchItemTypes", () =>
          HttpResponse.json({ results: [MERCH_TOTE.itemType] })
        ),
        save: http.put("*/v1/manage/merch/:id", async ({ request }) =>
          HttpResponse.json({
            result: { ...MERCH_TOTE, ...((await request.json()) as object) },
          })
        ),
      },
    },
  },
} satisfies Meta<typeof MerchForm>;

export default meta;
type Story = StoryObj<typeof meta>;

/** $18 minimum, with a $25 suggested price */
export const WithSuggestedPrice: Story = {
  args: { merch: { ...MERCH_TOTE, suggestedPrice: 2500 } },
};

/** A suggested price below the minimum isn't saved */
export const SuggestedBelowMinimum: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(await canvas.findByLabelText(/suggested price/i), "5");
    await userEvent.click(canvas.getByRole("button", { name: /save/i }));
    await waitFor(() =>
      expect(canvas.getByText(/can't be lower than the minimum/i)).toBeVisible()
    );
  },
};
