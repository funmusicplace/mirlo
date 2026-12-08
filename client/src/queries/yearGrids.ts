import {
  QueryFunction,
  queryOptions,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";

import * as api from "./fetch/fetchWrapper";
import { QUERY_KEY_ARTISTS, queryKeyIncludes } from "./queryKeys";

const fetchProfileYearGrid: QueryFunction<
  YearGrid,
  ["fetchProfileYearGrid", { profileSlug: string; year: string }, ...unknown[]]
> = ({ queryKey: [_, { profileSlug, year }], signal }) =>
  api
    .get<{
      result: YearGrid;
    }>(`v1/profiles/${profileSlug}/grid/year/${year}`, { signal })
    .then((r) => r.result);

export function queryProfileYearGrid(
  opts: {
    profileSlug: string;
    year: string;
  },
  { untilImage = false } = {}
) {
  return queryOptions({
    queryKey: ["fetchProfileYearGrid", opts, QUERY_KEY_ARTISTS],
    queryFn: fetchProfileYearGrid,
    refetchInterval: (query) =>
      untilImage &&
      !query.state.data?.storyImageUrl &&
      query.state.dataUpdateCount < 30
        ? 2000
        : false,
  });
}

const fetchManagedYearGrid: QueryFunction<
  SavedYearGrid | null,
  ["fetchManagedYearGrid", { profileId?: number; year: string }, ...unknown[]]
> = ({ queryKey: [_, { profileId, year }], signal }) =>
  api
    .get<{
      result: SavedYearGrid | null;
    }>(`v1/manage/profiles/${profileId}/grid/year/${year}`, { signal })
    .then((r) => r.result);

export function queryManagedYearGrid(opts: {
  profileId?: number;
  year: string;
}) {
  return queryOptions({
    queryKey: ["fetchManagedYearGrid", opts, QUERY_KEY_ARTISTS],
    queryFn: fetchManagedYearGrid,
    enabled: !!opts.profileId,
  });
}

const fetchSupportedProfiles: QueryFunction<
  SupportedProfile[],
  ["fetchSupportedProfiles", { userId?: number; year: string }]
> = ({ queryKey: [_, { userId, year }], signal }) =>
  api
    .get<{
      results: SupportedProfile[];
    }>(`v1/users/${userId}/supportedProfiles?year=${year}`, { signal })
    .then((r) => r.results);

export function querySupportedProfiles(opts: {
  userId?: number;
  year: string;
}) {
  return queryOptions({
    queryKey: ["fetchSupportedProfiles", opts],
    queryFn: fetchSupportedProfiles,
    enabled: !!opts.userId,
  });
}

export function useSaveYearGridMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      profileId,
      year,
      ...body
    }: {
      profileId: number;
      year: string;
      kind: YearGrid["kind"];
      items: number[];
      headline: string | null;
      description?: string | null;
      published: boolean;
    }) =>
      api
        .put<
          typeof body,
          { result: SavedYearGrid }
        >(`v1/manage/profiles/${profileId}/grid/year/${year}`, body)
        .then((r) => r.result),
    async onSuccess() {
      await client.invalidateQueries({
        predicate: (query) => queryKeyIncludes(query, QUERY_KEY_ARTISTS),
      });
    },
  });
}

const fetchYearGridImageFile: QueryFunction<
  File,
  ["fetchYearGridImageFile", { url: string; fileName: string }]
> = async ({ queryKey: [_, { url, fileName }], signal }) => {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Could not fetch ${url}: ${response.status}`);
  }
  return new File([await response.blob()], fileName, { type: "image/png" });
};

export function queryYearGridImageFile(
  opts: { url: string; fileName: string },
  enabled = true
) {
  return queryOptions({
    queryKey: ["fetchYearGridImageFile", opts],
    queryFn: fetchYearGridImageFile,
    staleTime: Infinity,
    enabled,
  });
}
