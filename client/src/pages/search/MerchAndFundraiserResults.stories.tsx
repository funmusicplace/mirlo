import type { Meta, StoryObj } from "@storybook/react";
import { http, HttpResponse } from "msw";

import {
  FULL_ARTIST,
  MERCH_POSTER,
  MERCH_TOTE,
  MERCH_TSHIRT,
} from "../../showcase/artistPage/artistPageData";
import { makeFundraiser } from "../../showcase/fundraisers/fundraiserFixtures";
import { authAs } from "../../showcase/shared/helpers";

import MerchAndFundraiserResults from "./MerchAndFundraiserResults";

const FUNDRAISER = {
  ...makeFundraiser({ daysLeft: 12 }),
  urlSlug: "press-tidal-hours",
  artist: FULL_ARTIST,
  images: [],
};

const listHandlers = (merch: Merch[], fundraisers: unknown[]) => ({
  merch: http.get("*/v1/merch", () =>
    HttpResponse.json({ results: merch, total: merch.length })
  ),
  fundraisers: http.get("*/v1/fundraisers", () =>
    HttpResponse.json({ results: fundraisers, total: fundraisers.length })
  ),
});

/** The merch and fundraiser sections of the public search page */
const meta = {
  title: "Features/Search/MerchAndFundraiserResults",
  component: MerchAndFundraiserResults,
  args: { search: null },
  parameters: {
    msw: {
      handlers: {
        auth: authAs(null),
        ...listHandlers([MERCH_TSHIRT, MERCH_TOTE, MERCH_POSTER], [FUNDRAISER]),
      },
    },
  },
} satisfies Meta<typeof MerchAndFundraiserResults>;

export default meta;
type Story = StoryObj<typeof meta>;

/** No search yet: recent merch and active fundraisers */
export const Recent: Story = {};

/** Results for a search term */
export const WithSearch: Story = {
  args: { search: "tide" },
};

/** Nothing matches */
export const NoResults: Story = {
  args: { search: "zzz" },
  parameters: { msw: { handlers: listHandlers([], []) } },
};
