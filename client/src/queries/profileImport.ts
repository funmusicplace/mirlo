import { QueryFunction, queryOptions } from "@tanstack/react-query";
import { ImportedReleaseRecord } from "utils/profileImport/importedReleaseRecords";

import * as api from "./fetch/fetchWrapper";
import { QUERY_KEY_PROFILE_IMPORT } from "./queryKeys";

const fetchImportedReleases: QueryFunction<
  ImportedReleaseRecord[],
  [typeof QUERY_KEY_PROFILE_IMPORT, "releases", { artistId?: number }]
> = ({ queryKey: [, , { artistId }], signal }) =>
  api
    .get<{
      results: ImportedReleaseRecord[];
    }>(`v1/manage/artists/${artistId}/importedReleases`, { signal })
    .then((r) => r.results);

export function queryImportedReleases(opts: { artistId?: number }) {
  return queryOptions({
    queryKey: [
      QUERY_KEY_PROFILE_IMPORT,
      "releases",
      { artistId: opts.artistId },
    ],
    queryFn: fetchImportedReleases,
    enabled: !!opts.artistId,
  });
}
