import { QueryFunction, queryOptions } from "@tanstack/react-query";

import * as api from "./fetch/fetchWrapper";
import { QUERY_KEY_ARTISTS } from "./queryKeys";

const fetchProfileYearGrid: QueryFunction<
  YearGrid,
  ["fetchProfileYearGrid", { profileSlug: string; year: string }, ...unknown[]]
> = ({ queryKey: [_, { profileSlug, year }], signal }) =>
  api
    .get<{
      result: YearGrid;
    }>(`v1/profiles/${profileSlug}/grid/year/${year}`, { signal })
    .then((r) => r.result);

export function queryProfileYearGrid(opts: {
  profileSlug: string;
  year: string;
}) {
  return queryOptions({
    queryKey: ["fetchProfileYearGrid", opts, QUERY_KEY_ARTISTS],
    queryFn: fetchProfileYearGrid,
  });
}
