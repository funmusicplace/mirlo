import {
  QueryFunction,
  queryOptions,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";

import * as api from "./fetch/fetchWrapper";
import { QUERY_KEY_CATALOG_EXPORT } from "./queryKeys";

export const CATALOG_EXPORT_FORMATS = ["flac", "alac", "wav"] as const;

export type CatalogExportFormat = (typeof CATALOG_EXPORT_FORMATS)[number];

export const FAIRCAMP_EXPORT_FORMATS: readonly CatalogExportFormat[] = ["flac"];

export type CatalogExportReleaseStatus =
  | "QUEUED"
  | "READY"
  | "FAILED"
  | "NO_AUDIO"
  | "OUTDATED";

export type CatalogExportRelease = {
  trackGroupId: number;
  title: string | null;
  status: CatalogExportReleaseStatus;
  missingTrackCount: number;
};

export type CatalogExportState =
  | "PREPARING"
  | "ASSEMBLING"
  | "READY"
  | "FAILED";

export type CatalogExport = {
  state: CatalogExportState;
  format: CatalogExportFormat;
  asFaircampSite: boolean;
  linkPaymentsToInstance: boolean;
  includeProfile: boolean;
  includePosts: boolean;
  archiveSize: number | null;
  archiveExpiresAt: string | null;
  releases: CatalogExportRelease[];
};

const POLL_INTERVAL_MS = 10_000;

const fetchCatalogExport: QueryFunction<
  CatalogExport | null,
  [
    "fetchCatalogExport",
    { artistId: number; format: CatalogExportFormat },
    ...any,
  ]
> = ({ queryKey: [_, { artistId, format }], signal }) =>
  api
    .get<{
      result: CatalogExport | null;
    }>(`v1/manage/artists/${artistId}/catalogExport?format=${format}`, {
      signal,
    })
    .then((r) => r.result);

const isInProgress = (catalogExport: CatalogExport | null | undefined) =>
  catalogExport?.state === "PREPARING" || catalogExport?.state === "ASSEMBLING";

export function queryCatalogExport(
  artistId: number,
  format: CatalogExportFormat
) {
  return queryOptions({
    queryKey: [
      "fetchCatalogExport",
      { artistId, format },
      QUERY_KEY_CATALOG_EXPORT,
    ],
    queryFn: fetchCatalogExport,
    enabled: isFinite(artistId),
    refetchInterval: (query) =>
      isInProgress(query.state.data) ? POLL_INTERVAL_MS : false,
  });
}

export function usePrepareCatalogExportMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      artistId,
      format,
      asFaircampSite,
      linkPaymentsToInstance,
      includeProfile,
      includePosts,
    }: {
      artistId: number;
      format: CatalogExportFormat;
      asFaircampSite: boolean;
      linkPaymentsToInstance: boolean;
      includeProfile: boolean;
      includePosts: boolean;
    }) =>
      api
        .post<
          {
            format: CatalogExportFormat;
            asFaircampSite: boolean;
            linkPaymentsToInstance: boolean;
            includeProfile: boolean;
            includePosts: boolean;
          },
          { result: CatalogExport | null }
        >(`v1/manage/artists/${artistId}/catalogExport`, {
          format,
          asFaircampSite,
          linkPaymentsToInstance,
          includeProfile,
          includePosts,
        })
        .then((r) => r.result),
    onSuccess: (catalogExport, { artistId, format }) => {
      client.setQueryData(
        queryCatalogExport(artistId, format).queryKey,
        catalogExport
      );
    },
  });
}
