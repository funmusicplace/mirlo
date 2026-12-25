import { http, HttpResponse } from "msw";

import { MERCH_TOTE } from "../artistPage/artistPageData";
import { makeFundraiser } from "../fundraisers/fundraiserFixtures";
import { SHOWCASE_ARTIST } from "../shared/fixtures";

type SearchProfile = Artist & {
  isLabel: boolean;
  subscriptions: boolean;
  fundraiser: boolean;
};

const profile = (
  id: number,
  name: string,
  isLabel: boolean,
  offers: { subscriptions: boolean; fundraiser: boolean }
): SearchProfile => ({
  ...SHOWCASE_ARTIST,
  id,
  name,
  urlSlug: name.toLowerCase().replace(/ /g, "-"),
  isLabel,
  ...offers,
});

export const SEARCH_PROFILES = [
  profile(7, "Lumen Tide", false, { subscriptions: true, fundraiser: false }),
  profile(8, "Tidewater", false, { subscriptions: false, fundraiser: true }),
  profile(9, "Tide Pool", false, { subscriptions: false, fundraiser: false }),
  profile(10, "Tidal Records", true, { subscriptions: true, fundraiser: true }),
  profile(11, "Low Tide Label", true, {
    subscriptions: false,
    fundraiser: false,
  }),
];

export const searchHandlers = [
  http.get("*/v1/artists", ({ request }) => {
    const params = new URL(request.url).searchParams;
    const results = SEARCH_PROFILES.filter(
      (p) =>
        String(p.isLabel) === params.get("isLabel") &&
        (!params.get("hasSubscriptions") || p.subscriptions) &&
        (!params.get("hasFundraiser") || p.fundraiser)
    );
    return HttpResponse.json({ results, total: results.length });
  }),
  http.get("*/v1/merch", () =>
    HttpResponse.json({
      results: [{ ...MERCH_TOTE, artist: SHOWCASE_ARTIST }],
      total: 1,
    })
  ),
  http.get("*/v1/fundraisers", () =>
    HttpResponse.json({
      results: [
        {
          ...makeFundraiser({ daysLeft: 12 }),
          name: "Press Tidal Hours",
          urlSlug: "press-tidal-hours",
          artist: SHOWCASE_ARTIST,
          images: [],
        },
      ],
      total: 1,
    })
  ),
  http.get("*/v1/tracks", () => HttpResponse.json({ results: [], total: 0 })),
  http.get("*/v1/trackGroups", () =>
    HttpResponse.json({ results: [], total: 0 })
  ),
  http.get("*/v1/tags", () => HttpResponse.json({ results: [], total: 0 })),
];
