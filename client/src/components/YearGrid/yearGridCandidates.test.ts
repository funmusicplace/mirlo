import { describe, expect, test } from "vitest";

import {
  availableFilters,
  candidatesFor,
  filterCandidates,
  groupByMonth,
  sortCandidates,
  toYearGrid,
} from "./yearGridCandidates";
import type { Candidate } from "./yearGridCandidates";

const summary = (
  firstAt: string,
  lastAt: string,
  plays = 0
): SupportSummary => ({
  paid: false,
  sources: plays ? ["play"] : ["purchase"],
  plays,
  firstAt,
  lastAt,
});

const release = (id: number) => ({ id, title: `R${id}` }) as TrackGroup;

const supported = [
  {
    ...summary("2026-03-02T00:00:00Z", "2026-11-01T00:00:00Z", 3),
    profile: { id: 1, name: "One" } as Artist,
    releases: [
      {
        ...summary("2026-03-02T00:00:00Z", "2026-11-01T00:00:00Z", 3),
        trackGroup: release(10),
      },
      {
        ...summary("2026-07-01T00:00:00Z", "2026-07-01T00:00:00Z"),
        trackGroup: release(11),
      },
    ],
  },
  {
    ...summary("2026-01-05T00:00:00Z", "2026-03-20T00:00:00Z", 9),
    profile: { id: 2, name: "Two" } as Artist,
    releases: [
      {
        ...summary("2026-07-01T00:00:00Z", "2026-07-01T00:00:00Z"),
        trackGroup: release(11),
      },
    ],
  },
] as SupportedProfile[];

const ids = (list: { id: number }[]) => list.map((c) => c.id);

describe("yearGridCandidates", () => {
  test("uses profiles for an artist grid and each release once for a release grid", () => {
    expect(ids(candidatesFor(supported, "ARTISTS"))).toEqual([1, 2]);
    expect(ids(candidatesFor(supported, "RELEASES"))).toEqual([10, 11]);
  });

  test("groups by the month each was first supported", () => {
    const groups = groupByMonth(candidatesFor(supported, "ARTISTS"));

    expect(groups.map((g) => [g.month, ids(g.candidates)])).toEqual([
      [0, [2]],
      [2, [1]],
    ]);
  });

  test("sorts by plays, first found or most recent", () => {
    const artists = candidatesFor(supported, "ARTISTS");

    expect(ids(sortCandidates(artists, "mostPlayed"))).toEqual([2, 1]);
    expect(ids(sortCandidates(artists, "firstFound"))).toEqual([2, 1]);
    expect(ids(sortCandidates(artists, "mostRecent"))).toEqual([1, 2]);
  });

  test("builds the card's grid in the kept order", () => {
    const [one, two] = candidatesFor(supported, "ARTISTS");
    const grid = toYearGrid(2026, "ARTISTS", [two, one]);

    expect(ids(grid.items)).toEqual([2, 1]);
    expect(grid.rows).toEqual([1, 1]);
  });

  test("filters by how each was supported", () => {
    const withSources = (id: number, sources: SupportSource[]) =>
      ({ id, sources }) as Candidate;
    const candidates = [
      withSources(1, ["purchase", "play"]),
      withSources(2, ["play"]),
      withSources(3, ["download", "free"]),
      withSources(4, ["favorite"]),
      withSources(5, ["subscription", "tip"]),
      withSources(6, ["pledge"]),
    ];
    const ids = (filter: Parameters<typeof filterCandidates>[1]) =>
      filterCandidates(candidates, filter).map((c) => c.id);
    expect(ids("all")).toEqual([1, 2, 3, 4, 5, 6]);
    expect(ids("bought")).toEqual([1]);
    expect(ids("played")).toEqual([1, 2]);
    expect(ids("downloaded")).toEqual([3]);
    expect(ids("subscribed")).toEqual([5]);
    expect(ids("tipped")).toEqual([5]);
    expect(ids("pledged")).toEqual([6]);
  });

  test("offers only the filters something matches", () => {
    const withSources = (id: number, sources: SupportSource[]) =>
      ({ id, sources }) as Candidate;
    expect(
      availableFilters([
        withSources(1, ["purchase", "play"]),
        withSources(2, ["favorite"]),
      ])
    ).toEqual(["all", "bought", "played"]);
  });
});
