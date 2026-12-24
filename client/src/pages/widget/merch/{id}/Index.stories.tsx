import type { Meta, StoryObj } from "@storybook/react";
import { expect, within } from "@storybook/test";
import { noPageScroll, widgetRoute } from "components/Widget/widgetStoryUtils";
import { http, HttpResponse } from "msw";

import { MERCH_TOTE } from "../../../../showcase/artistPage/artistPageData";
import { authAs } from "../../../../showcase/shared/helpers";

import MerchWidgetPage from "./Index";

/**
 * The embeddable merch widget, as served at /widget/merch/:id. Every link
 * opens the merch page in a new tab; there's no buying inside the embed.
 */
const meta = {
  title: "Features/Embeds/MerchWidget",
  component: MerchWidgetPage,
  decorators: [
    noPageScroll,
    (Story) => (
      <div className="h-[200px] w-[700px] max-w-full">
        <Story />
      </div>
    ),
  ],
  parameters: {
    layout: "fullscreen",
    reactRouter: widgetRoute("merch", MERCH_TOTE.id),
    msw: {
      handlers: {
        auth: authAs(null),
        merch: http.get("*/v1/merch/:id", () =>
          HttpResponse.json({ result: MERCH_TOTE })
        ),
      },
    },
  },
} satisfies Meta<typeof MerchWidgetPage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The tote bag, linking out to its merch page */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const link = await within(canvasElement).findByRole("link", {
      name: /view merch/i,
    });
    await expect(link).toHaveAttribute("target", "_blank");
  },
};

/** The merch was deleted or made private */
export const NotFound: Story = {
  parameters: {
    msw: {
      handlers: {
        merch: http.get(
          "*/v1/merch/:id",
          () => new HttpResponse(null, { status: 404 })
        ),
      },
    },
  },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText(/doesn't exist/i)
    ).toBeVisible();
  },
};
