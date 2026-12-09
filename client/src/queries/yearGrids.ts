import {
  QueryFunction,
  queryOptions,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { sortBy } from "lodash";
import React from "react";
import useJobStatusCheck from "utils/useJobStatusCheck";

import * as api from "./fetch/fetchWrapper";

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
    queryKey: ["fetchProfileYearGrid", opts],
    queryFn: fetchProfileYearGrid,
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
    queryKey: ["fetchManagedYearGrid", opts],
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

const useRefetchWhenImagesReady = () => {
  const client = useQueryClient();
  const reload = React.useCallback(
    () => client.invalidateQueries({ queryKey: ["fetchProfileYearGrid"] }),
    [client]
  );
  const { setUploadJobs } = useJobStatusCheck({
    reload,
    queue: "yearGridImages",
  });
  return (jobId: string | null) =>
    jobId && setUploadJobs([{ jobId, jobStatus: "waiting" }]);
};

export function useSaveYearGridMutation() {
  const client = useQueryClient();
  const watchImageJob = useRefetchWhenImagesReady();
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
          { result: SavedYearGrid & { imageJobId: string | null } }
        >(`v1/manage/profiles/${profileId}/grid/year/${year}`, body)
        .then((r) => r.result),
    async onSuccess({ imageJobId }) {
      watchImageJob(imageJobId);
      await Promise.all([
        client.invalidateQueries({ queryKey: ["fetchManagedYearGrid"] }),
        client.invalidateQueries({ queryKey: ["fetchProfileYearGrid"] }),
      ]);
    },
  });
}

export function useReorderYearGridMutation(profileSlug: string, year: string) {
  const client = useQueryClient();
  const { mutateAsync: save } = useSaveYearGridMutation();
  const { queryKey } = queryProfileYearGrid({ profileSlug, year });
  return useMutation({
    mutationFn: ({
      profileId,
      grid,
      ids,
    }: {
      profileId: number;
      grid: YearGrid;
      ids: number[];
    }) =>
      save({
        profileId,
        year,
        kind: grid.kind,
        items: ids,
        headline: grid.headline,
        description: grid.description,
        published: true,
      }),
    onMutate({ grid, ids }) {
      const previous = client.getQueryData(queryKey);
      client.setQueryData(queryKey, {
        ...grid,
        items: sortBy(grid.items as { id: number }[], (item) =>
          ids.indexOf(item.id)
        ),
      } as YearGrid);
      return { previous };
    },
    onError(_error, _variables, context) {
      client.setQueryData(queryKey, context?.previous);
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
