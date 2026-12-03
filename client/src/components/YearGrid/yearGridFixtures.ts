import { RELEASES, SHOWCASE_ARTIST } from "../../showcase/shared/fixtures";

export const LISTENER: Artist = {
  ...SHOWCASE_ARTIST,
  id: 90,
  name: "Robin Ashe",
  urlSlug: "robin",
  isListenerProfile: true,
};

const COVER_RELEASES = Object.values(RELEASES).filter((r) => r.cover);

const releases = (count: number): TrackGroup[] =>
  Array.from({ length: count }, (_, i) => {
    const base = COVER_RELEASES[i % COVER_RELEASES.length];
    return { ...base, id: 1000 + i, title: `${base.title} ${i + 1}` };
  });

export const releaseGrid = (count: number, rows: number[]): YearGrid => ({
  year: 2026,
  kind: "RELEASES",
  headline: null,
  rows,
  items: releases(count),
});
