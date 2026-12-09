import { minBy, range } from "lodash";

export const MAX_GRID_ITEMS = 30;

const GRID_HEIGHT_TO_WIDTH = 4 / 3;

const splitIntoRows = (count: number, rowCount: number) => {
  const base = Math.floor(count / rowCount);
  const fuller = count % rowCount;
  return [
    ...Array(rowCount - fuller).fill(base),
    ...Array(fuller).fill(base + 1),
  ] as number[];
};

export const heightOf = (rows: number[]) =>
  rows.reduce((height, tiles) => height + 1 / tiles, 0);

export const layoutGrid = (count: number): number[] =>
  minBy(
    range(1, count + 1).map((rowCount) => splitIntoRows(count, rowCount)),
    (rows) => Math.abs(heightOf(rows) - GRID_HEIGHT_TO_WIDTH)
  ) ?? [];
