import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, waitFor, within } from "@storybook/test";
import { http, HttpResponse } from "msw";

import {
  MERCH,
  MERCH_VINYL,
} from "../../../../showcase/artistPage/artistPageData";
import {
  RELEASES,
  SHOWCASE_ARTIST,
} from "../../../../showcase/shared/fixtures";

import ReleaseMerch from "./ReleaseMerch";

const merchHandler = (merch: Merch[]) =>
  http.get("*/v1/manage/artists/:artistId/merch", () =>
    HttpResponse.json({ results: merch })
  );

let created: Partial<Merch> | undefined;

/**
 * The merch section on the release edit page: the artist's merch that comes
 * with a download of this release, and a button that creates a new item
 * already linked to it.
 */
const meta = {
  title: "Features/Releases/ReleaseMerch",
  component: ReleaseMerch,
  args: { artist: SHOWCASE_ARTIST, trackGroup: RELEASES.tidal },
  parameters: {
    msw: {
      handlers: {
        merch: merchHandler(MERCH),
        create: http.post(
          "*/v1/manage/artists/:artistId/merch",
          async ({ request }) => {
            created = (await request.json()) as Partial<Merch>;
            return HttpResponse.json({
              result: { ...MERCH_VINYL, id: "new-merch", ...created },
            });
          }
        ),
      },
    },
  },
} satisfies Meta<typeof ReleaseMerch>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Two of the artist's four items include this release */
export const WithMerch: Story = {};

export const NoMerch: Story = {
  parameters: { msw: { handlers: { merch: merchHandler([]) } } },
};

/** The new item is named after the release and linked to it */
export const CreateMerch: Story = {
  play: async ({ canvasElement }) => {
    created = undefined;
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole("button", {
        name: "Create merch for this release",
      })
    );
    await waitFor(() =>
      expect(created).toMatchObject({
        title: RELEASES.tidal.title,
        includePurchaseTrackGroupId: RELEASES.tidal.id,
      })
    );
  },
};
