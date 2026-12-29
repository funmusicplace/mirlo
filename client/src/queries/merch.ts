import {
  QueryFunction,
  queryOptions,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";

import * as api from "./fetch/fetchWrapper";
import {
  QUERY_KEY_MERCH,
  queryKeyIncludes,
  queryKeyMatches,
} from "./queryKeys";

const fetchMerch: QueryFunction<
  Merch,
  ["fetchMerch", { merchId: string; artistId: string }]
> = ({ queryKey: [_, { merchId, artistId }], signal }) => {
  return api
    .get<{
      result: Merch;
    }>(`v1/merch/${merchId}?artistId=${artistId}`, {
      signal,
    })
    .then((r) => r.result);
};

export function queryMerch(opts: { merchId: string; artistId: string }) {
  return queryOptions({
    queryKey: [
      "fetchMerch",
      {
        merchId: opts.merchId,
        artistId: opts.artistId,
      },
    ],
    queryFn: fetchMerch,
    enabled: !!opts.merchId,
  });
}

export type MerchListQueryOptions = {
  skip?: number;
  take?: number;
  title?: string;
};

const fetchMerchList: QueryFunction<
  { results: Merch[]; total?: number },
  ["fetchMerchList", MerchListQueryOptions, ...unknown[]]
> = ({ queryKey: [_, { skip, take, title }], signal }) => {
  const params = new URLSearchParams();
  if (skip) params.append("skip", String(skip));
  if (take) params.append("take", String(take));
  if (title) params.append("title", title);

  return api.get(`v1/merch?${params}`, { signal });
};

export function queryMerchList(
  opts: MerchListQueryOptions,
  { enabled = true }: { enabled?: boolean } = {}
) {
  return queryOptions({
    queryKey: ["fetchMerchList", opts, QUERY_KEY_MERCH],
    queryFn: fetchMerchList,
    enabled,
  });
}

async function createMerch(opts: {
  merch: Partial<Merch>;
}): Promise<{ result: Merch }> {
  return await api.post(
    `v1/manage/artists/${opts.merch.artistId}/merch`,
    opts.merch
  );
}

export function useCreateMerchMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: createMerch,
    async onSuccess() {
      await client.invalidateQueries({
        predicate: (query) => queryKeyIncludes(query, QUERY_KEY_MERCH),
      });
    },
  });
}

async function updateMerch(opts: {
  merchId: string;
  merch: Partial<Merch>;
}): Promise<{ result: Merch }> {
  return api.put(`v1/manage/merch/${opts.merchId}`, opts.merch);
}

export function useUpdateMerchMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: updateMerch,
    async onSuccess(_, { merchId }) {
      await client.invalidateQueries({
        predicate: (query) =>
          queryKeyMatches(query, { merchId }) ||
          queryKeyIncludes(query, QUERY_KEY_MERCH),
      });
    },
  });
}

async function deleteMerch({ merchId }: { merchId: string }) {
  return api.del(`v1/manage/merch/${merchId}`);
}

export function useDeleteMerchMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: deleteMerch,
    async onSuccess(_, { merchId }) {
      await client.invalidateQueries({
        predicate: (query) =>
          queryKeyMatches(query, { merchId }) ||
          queryKeyIncludes(query, QUERY_KEY_MERCH),
      });
    },
  });
}

async function deleteMerchImage(opts: {
  merchId: string;
  merchImageId: string;
}) {
  return api.del(`v1/manage/merch/${opts.merchId}/images/${opts.merchImageId}`);
}

export function useDeleteMerchImageMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: deleteMerchImage,
    async onSuccess(_, { merchId }) {
      await client.invalidateQueries({
        predicate: (query) =>
          queryKeyMatches(query, { merchId }) ||
          queryKeyIncludes(query, QUERY_KEY_MERCH),
      });
    },
  });
}

async function reorderMerchImages(opts: {
  merchId: string;
  merchImageIds: string[];
}) {
  return api.put(`v1/manage/merch/${opts.merchId}/images`, {
    merchImageIds: opts.merchImageIds,
  });
}

export function useReorderMerchImagesMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: reorderMerchImages,
    async onSuccess(_, { merchId }) {
      await client.invalidateQueries({
        predicate: (query) =>
          queryKeyMatches(query, { merchId }) ||
          queryKeyIncludes(query, QUERY_KEY_MERCH),
      });
    },
  });
}
