import type { Meta, StoryObj } from "@storybook/react";
import { http, HttpResponse } from "msw";

import {
  MERCH_POSTER,
  MERCH_TOTE,
  MERCH_TSHIRT,
} from "../../showcase/artistPage/artistPageData";
import { authAs } from "../../showcase/shared/helpers";

import MerchResults from "./MerchResults";

const merchHandler = (merch: Merch[]) =>
  http.get("*/v1/merch", () =>
    HttpResponse.json({ results: merch, total: merch.length })
  );

/** The merch section of the public search page */
const meta = {
  title: "Features/Search/MerchResults",
  component: MerchResults,
  args: { search: null },
  parameters: {
    msw: {
      handlers: {
        auth: authAs(null),
        merch: merchHandler([MERCH_TSHIRT, MERCH_TOTE, MERCH_POSTER]),
      },
    },
  },
} satisfies Meta<typeof MerchResults>;

export default meta;
type Story = StoryObj<typeof meta>;

/** No search yet: recent merch */
export const Recent: Story = {};

/** Results for a search term */
export const WithSearch: Story = {
  args: { search: "tide" },
};

/** Nothing matches */
export const NoResults: Story = {
  args: { search: "zzz" },
  parameters: { msw: { handlers: { merch: merchHandler([]) } } },
};
