import type { Meta, StoryObj } from "@storybook/react";
import { http, HttpResponse } from "msw";

import { FULL_ARTIST } from "../../showcase/artistPage/artistPageData";
import { makeFundraiser } from "../../showcase/fundraisers/fundraiserFixtures";
import { authAs } from "../../showcase/shared/helpers";

import FundraiserResults from "./FundraiserResults";

const FUNDRAISER = {
  ...makeFundraiser({ daysLeft: 12 }),
  urlSlug: "press-tidal-hours",
  artist: FULL_ARTIST,
  images: [],
};

const fundraiserHandler = (fundraisers: unknown[]) =>
  http.get("*/v1/fundraisers", () =>
    HttpResponse.json({ results: fundraisers, total: fundraisers.length })
  );

/** The fundraiser section of the public search page */
const meta = {
  title: "Features/Search/FundraiserResults",
  component: FundraiserResults,
  args: { search: null },
  parameters: {
    msw: {
      handlers: {
        auth: authAs(null),
        fundraisers: fundraiserHandler([FUNDRAISER]),
      },
    },
  },
} satisfies Meta<typeof FundraiserResults>;

export default meta;
type Story = StoryObj<typeof meta>;

/** No search yet: active fundraisers */
export const Active: Story = {};

/** Results for a search term */
export const WithSearch: Story = {
  args: { search: "vinyl" },
};

/** Nothing matches */
export const NoResults: Story = {
  args: { search: "zzz" },
  parameters: { msw: { handlers: { fundraisers: fundraiserHandler([]) } } },
};
