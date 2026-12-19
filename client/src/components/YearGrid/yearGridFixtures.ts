import { pick, sumBy, uniq } from "lodash";
import { layoutGrid } from "utils/layoutGrid";

import { LISTENER_CAPABILITIES } from "../../../test/mocks";
import { RELEASES, SHOWCASE_ARTIST } from "../../showcase/shared/fixtures";

export const LISTENER: Artist = {
  ...SHOWCASE_ARTIST,
  id: 90,
  name: "Robin Ashe",
  urlSlug: "robin",
  type: "LISTENER",
  capabilities: LISTENER_CAPABILITIES,
};

const COVER_RELEASES = Object.values(RELEASES).filter((r) => r.cover);

const releases = (count: number): TrackGroup[] =>
  Array.from({ length: count }, (_, i) => {
    const base = COVER_RELEASES[i % COVER_RELEASES.length];
    return { ...base, id: 1000 + i, title: `${base.title} ${i + 1}` };
  });

export const releaseGrid = (count: number): YearGrid => ({
  year: 2026,
  kind: "RELEASES",
  headline: null,
  description: null,
  rows: layoutGrid(count),
  items: releases(count),
});

const ARTIST_NAMES = [
  "Lumen Tide",
  "Ada Rivers",
  "Theo Marsh",
  "Harbour Lights",
  "Fen Choir",
  "Night Ferry",
];

const SUPPORT: Pick<SupportSummary, "sources" | "plays" | "paid">[] = [
  { sources: ["purchase", "play"], plays: 31, paid: true },
  { sources: ["play"], plays: 12, paid: false },
  { sources: ["free", "favorite"], plays: 0, paid: false },
  { sources: ["purchase"], plays: 0, paid: true },
  { sources: ["play"], plays: 4, paid: false },
  { sources: ["tip", "play"], plays: 9, paid: true },
  { sources: ["subscription", "purchase", "play"], plays: 22, paid: true },
  { sources: ["pledge"], plays: 0, paid: false },
  { sources: ["free"], plays: 0, paid: false },
];

const MONTHS = [0, 1, 2, 2, 4, 6, 6, 9, 11];

const supportFor = (i: number) => {
  const base = SUPPORT[i % SUPPORT.length];
  const round = Math.floor(i / SUPPORT.length);
  return { ...base, plays: base.plays && base.plays + round * 3 };
};

export const supportedProfiles = (
  releaseCount = SUPPORT.length
): SupportedProfile[] =>
  ARTIST_NAMES.map((name, profileIndex) => {
    const profile: Artist = {
      ...SHOWCASE_ARTIST,
      id: 200 + profileIndex,
      name,
      urlSlug: name.toLowerCase().replace(/ /g, "-"),
    };
    const own = releases(releaseCount).filter(
      (_, i) => i % ARTIST_NAMES.length === profileIndex
    );
    const releaseRows = own.map((trackGroup) => {
      const i = trackGroup.id - 1000;
      const at = new Date(
        Date.UTC(2026, MONTHS[i % MONTHS.length], 3 + (i % 25))
      ).toISOString();
      return {
        ...supportFor(i),
        firstAt: at,
        lastAt: at,
        trackGroup: {
          ...pick(trackGroup, ["id", "title", "urlSlug", "cover"]),
          artist: pick(profile, ["id", "name", "urlSlug", "avatar"]),
        } as TrackGroup,
      };
    });
    const firstAt =
      releaseRows[0]?.firstAt ?? new Date(Date.UTC(2026, 5, 1)).toISOString();
    return {
      profile,
      paid: releaseRows.some((r) => r.paid),
      sources: uniq(releaseRows.flatMap((r) => r.sources)),
      plays: sumBy(releaseRows, "plays"),
      firstAt,
      lastAt: releaseRows.at(-1)?.lastAt ?? firstAt,
      releases: releaseRows,
    };
  });
