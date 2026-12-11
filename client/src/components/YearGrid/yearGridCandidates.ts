import { flatMap, groupBy, intersection, orderBy, uniqBy } from "lodash";
import { layoutGrid } from "utils/layoutGrid";

export const MAX_GRID_ITEMS = 30;

export type Candidate = SupportSummary & {
  id: number;
  item: Artist | TrackGroup;
  name: string;
  byline?: string;
  image?: string;
};

export type SortKey = "mostPlayed" | "firstFound" | "mostRecent";

export const SORT_KEYS: SortKey[] = ["mostPlayed", "firstFound", "mostRecent"];

export type SourceFilter =
  | "all"
  | "bought"
  | "played"
  | "downloaded"
  | "subscribed"
  | "tipped"
  | "pledged";

const filterSources: Record<SourceFilter, SupportSource[] | null> = {
  all: null,
  bought: ["purchase", "merch"],
  played: ["play"],
  downloaded: ["download"],
  subscribed: ["subscription"],
  tipped: ["tip"],
  pledged: ["pledge"],
};

export const filterCandidates = (
  candidates: Candidate[],
  filter: SourceFilter
) => {
  const sources = filterSources[filter];
  return sources
    ? candidates.filter((c) => intersection(c.sources, sources).length > 0)
    : candidates;
};

export const availableFilters = (candidates: Candidate[]): SourceFilter[] =>
  (Object.keys(filterSources) as SourceFilter[]).filter(
    (filter) =>
      filter === "all" || filterCandidates(candidates, filter).length > 0
  );

export const candidatesFor = (
  supported: SupportedProfile[],
  kind: YearGrid["kind"]
): Candidate[] =>
  kind === "ARTISTS"
    ? supported.map(({ profile, releases: _, ...summary }) => ({
        ...summary,
        id: profile.id,
        item: profile,
        name: profile.name,
        image: profile.avatar?.sizes?.[300],
      }))
    : uniqBy(
        flatMap(supported, (s) => s.releases),
        (r) => r.trackGroup.id
      ).map(({ trackGroup, ...summary }) => ({
        ...summary,
        id: trackGroup.id,
        item: trackGroup,
        name: trackGroup.title ?? "",
        byline: trackGroup.artist?.name,
        image: trackGroup.cover?.sizes?.[300],
      }));

const monthOf = (date: string) => new Date(date).getUTCMonth();

export const groupByMonth = (candidates: Candidate[]) =>
  orderBy(
    Object.entries(
      groupBy(orderBy(candidates, "firstAt"), (c) => monthOf(c.firstAt))
    ).map(([month, inMonth]) => ({
      month: Number(month),
      candidates: inMonth,
    })),
    "month"
  );

export const sortCandidates = (candidates: Candidate[], key: SortKey) => {
  if (key === "mostPlayed") {
    return orderBy(candidates, ["plays", "lastAt"], ["desc", "desc"]);
  }
  if (key === "firstFound") {
    return orderBy(candidates, "firstAt", "asc");
  }
  return orderBy(candidates, "lastAt", "desc");
};

export const toYearGrid = (
  year: number,
  kind: YearGrid["kind"],
  kept: Candidate[],
  {
    headline = null,
    description = null,
  }: Pick<Partial<YearGrid>, "headline" | "description"> = {}
) =>
  ({
    year,
    kind,
    headline: headline?.trim() || null,
    description: description?.trim() || null,
    items: kept.map((c) => c.item),
    rows: layoutGrid(kept.length),
  }) as YearGrid;
