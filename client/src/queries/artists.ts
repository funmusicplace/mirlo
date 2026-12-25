import {
  QueryFunction,
  queryOptions,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { getInjectedArtist } from "utils/injectedData";

import * as api from "./fetch/fetchWrapper";
import {
  QUERY_KEY_ARTISTS,
  QUERY_KEY_AUTH,
  QUERY_KEY_MERCH,
  QUERY_KEY_TRACK_GROUPS,
  queryKeyIncludes,
} from "./queryKeys";

const fetchArtist: QueryFunction<
  Artist,
  ["fetchArtist", { artistSlug?: string }]
> = ({ queryKey: [_, { artistSlug }], signal }) => {
  return api
    .get<{
      result: Artist;
    }>(`v1/artists/${artistSlug}?includeDefaultTier=true`, {
      signal,
    })
    .then((r) => r.result);
};

export function queryArtist(opts: { artistSlug?: string }) {
  return queryOptions({
    queryKey: ["fetchArtist", { artistSlug: opts.artistSlug }],
    queryFn: fetchArtist,
    initialData: () =>
      opts.artistSlug
        ? getInjectedArtist(opts.artistSlug, { partial: false })
        : undefined,
    placeholderData: () =>
      opts.artistSlug
        ? getInjectedArtist(opts.artistSlug, { partial: true })
        : undefined,
    enabled: !!opts.artistSlug,
  });
}

const fetchArtistSubscriptionTier: QueryFunction<
  ArtistSubscriptionTier,
  ["fetchArtistSubscriptionTier", { artistSlug?: string; tierId?: string }]
> = ({ queryKey: [_, { artistSlug, tierId }], signal }) => {
  return api
    .get<{
      result: ArtistSubscriptionTier;
    }>(`v1/artists/${artistSlug}/subscriptionTiers/${tierId}`, { signal })
    .then((r) => r.result);
};

export function queryArtistSubscriptionTier(opts: {
  artistSlug?: string;
  tierId?: string;
}) {
  return queryOptions({
    queryKey: ["fetchArtistSubscriptionTier", opts],
    queryFn: fetchArtistSubscriptionTier,
    enabled: !!opts.artistSlug && !!opts.tierId,
    retry: false,
  });
}

const fetchCataloguePrice: QueryFunction<
  { price: number | null; releaseCount: number },
  ["fetchCataloguePrice", { artistId?: number }, ...any]
> = ({ queryKey: [_, { artistId }], signal }) => {
  return api
    .get<{
      result: { price: number | null; releaseCount: number };
    }>(`v1/artists/${artistId}/purchaseCatalogue`, { signal })
    .then((r) => r.result);
};

export function queryCataloguePrice(opts: { artistId?: number }) {
  return queryOptions({
    queryKey: ["fetchCataloguePrice", opts, QUERY_KEY_ARTISTS],
    queryFn: fetchCataloguePrice,
    enabled: !!opts.artistId,
  });
}

export type ManagedArtist = Pick<
  Artist,
  "id" | "name" | "urlSlug" | "type" | "avatar"
> & { relationship: "owner" | "manager" | "label" };

type ManagedArtistsKey = ["fetchManagedArtists", object, ...unknown[]];

const fetchManagedArtists: QueryFunction<
  { results: ManagedArtist[] },
  ManagedArtistsKey
> = ({ queryKey: [_], signal }) => {
  return api.get(`v1/manage/artists`, { signal });
};

const managedArtistsQuery = {
  queryKey: ["fetchManagedArtists", {}, QUERY_KEY_ARTISTS] as ManagedArtistsKey,
  queryFn: fetchManagedArtists,
};

export function queryManagedArtists() {
  return queryOptions({
    ...managedArtistsQuery,
    select: ({ results }) => ({
      results: results.filter((a) => a.type !== "LISTENER"),
    }),
  });
}

export function queryListenerProfile() {
  return queryOptions({
    ...managedArtistsQuery,
    select: ({ results }) =>
      results.find(
        (a) => a.type === "LISTENER" && a.relationship === "owner"
      ) ?? null,
  });
}

const fetchLinkableArtists: QueryFunction<
  { results: ManagedArtist[] },
  ["fetchManagedArtists", { includeLabelArtists: true }, ...any]
> = ({ signal }) => {
  return api.get(`v1/manage/artists?includeLabelArtists=true`, { signal });
};

export function useCreateListenerProfileMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { urlSlug: string }) =>
      api
        .post<typeof body, { result: Artist }>(
          "v1/manage/listenerProfile",
          body
        )
        .then((r) => r.result),
    async onSuccess() {
      await client.invalidateQueries({
        predicate: (query) => queryKeyIncludes(query, QUERY_KEY_ARTISTS),
      });
    },
  });
}

export function queryLinkableArtists() {
  return queryOptions({
    queryKey: [
      "fetchManagedArtists",
      { includeLabelArtists: true } as const,
      QUERY_KEY_ARTISTS,
    ],
    queryFn: fetchLinkableArtists,
  });
}

const fetchUserArtists: QueryFunction<
  { results: Artist[] },
  ["fetchUserArtists", { userId?: number }, ...any]
> = ({ queryKey: [_, { userId }], signal }) => {
  return api.get(`v1/users/${userId}/artists`, { signal });
};

export function queryUserArtists(opts: { userId?: number }) {
  return queryOptions({
    queryKey: ["fetchUserArtists", opts, QUERY_KEY_ARTISTS],
    queryFn: fetchUserArtists,
    enabled: !!opts.userId,
  });
}

const fetchManagedArtistTrackGroups: QueryFunction<
  { results: TrackGroup[] },
  [
    "fetchUserTrackGroups",
    { artistId?: number; includeLabelReleases?: boolean },
    ...any,
  ]
> = ({ queryKey: [_, { artistId, includeLabelReleases }], signal }) => {
  const params = includeLabelReleases ? "?includeLabelReleases=true" : "";
  return api.get(`v1/manage/artists/${artistId}/trackGroups${params}`, {
    signal,
  });
};

export function queryManagedArtistTrackGroups(opts: {
  artistId?: number;
  includeLabelReleases?: boolean;
}) {
  return queryOptions({
    queryKey: ["fetchUserTrackGroups", opts, QUERY_KEY_TRACK_GROUPS],
    queryFn: fetchManagedArtistTrackGroups,
    enabled: !!opts.artistId,
  });
}

const fetchManagedArtistMerch: QueryFunction<
  { results: Merch[] },
  ["fetchUserMerch", { artistId?: number }, ...any]
> = ({ queryKey: [_, { artistId }], signal }) => {
  return api.get(`v1/manage/artists/${artistId}/merch`, { signal });
};

export function queryManagedArtistMerch(opts: { artistId?: number }) {
  return queryOptions({
    queryKey: ["fetchUserMerch", opts, QUERY_KEY_MERCH],
    queryFn: fetchManagedArtistMerch,
  });
}

export type TerminalReader = {
  id: string;
  label: string | null;
  deviceType: string;
  status: string | null;
};

const fetchManagedArtistReaders: QueryFunction<
  { results: TerminalReader[] },
  ["fetchManagedArtistReaders", { artistId?: number }]
> = ({ queryKey: [_, { artistId }], signal }) => {
  return api.get(`v1/manage/artists/${artistId}/readers`, { signal });
};

export function queryManagedArtistReaders(opts: { artistId?: number }) {
  return queryOptions({
    queryKey: ["fetchManagedArtistReaders", opts],
    queryFn: fetchManagedArtistReaders,
    enabled: !!opts.artistId,
  });
}

const fetchManagedArtistSubscriptionTiers: QueryFunction<
  { results: ArtistSubscriptionTier[] },
  [
    "fetchManagedArtistSubscriptionTiers",
    { artistId?: number; includeDefault?: boolean },
    ...any,
  ]
> = ({ queryKey: [_, { artistId, includeDefault }], signal }) => {
  return api.get(
    `v1/manage/artists/${artistId}/subscriptionTiers?${includeDefault ? "includeDefault=true" : ""}`,
    { signal }
  );
};

export function queryManagedArtistSubscriptionTiers(opts: {
  artistId?: number;
  includeDefault?: boolean;
}) {
  return queryOptions({
    queryKey: [
      "fetchManagedArtistSubscriptionTiers",
      opts,
      QUERY_KEY_TRACK_GROUPS,
    ],
    queryFn: fetchManagedArtistSubscriptionTiers,
    enabled: !!opts.artistId,
  });
}

const fetchManagedArtistSubscriptionTier: QueryFunction<
  ArtistSubscriptionTier,
  [
    "fetchManagedArtistSubscriptionTier",
    { artistId?: number; tierId?: number },
    ...any,
  ]
> = ({ queryKey: [_, { artistId, tierId }], signal }) => {
  return api
    .get<{
      result: ArtistSubscriptionTier;
    }>(`v1/manage/artists/${artistId}/subscriptionTiers/${tierId}`, { signal })
    .then((r) => r.result);
};

export function queryManagedArtistSubscriptionTier(opts: {
  artistId?: number;
  tierId?: number;
}) {
  return queryOptions({
    queryKey: [
      "fetchManagedArtistSubscriptionTier",
      opts,
      QUERY_KEY_TRACK_GROUPS,
    ],
    queryFn: fetchManagedArtistSubscriptionTier,
    enabled: Boolean(opts.artistId && opts.tierId),
  });
}

async function createSubscriptionTier(opts: {
  artistId: number;
  name: string;
}): Promise<{ result: ArtistSubscriptionTier }> {
  return api.post(`v1/manage/artists/${opts.artistId}/subscriptionTiers/`, {
    name: opts.name,
  });
}

export function useCreateSubscriptionTierMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: createSubscriptionTier,
    async onSuccess(_, { artistId }) {
      await client.invalidateQueries({
        queryKey: [
          "fetchManagedArtistSubscriptionTiers",
          { artistId },
          QUERY_KEY_TRACK_GROUPS,
        ],
      });
    },
  });
}

async function deleteSubscriptionTier(opts: {
  artistId: number;
  tierId: number;
}): Promise<void> {
  return api.del(
    `v1/manage/artists/${opts.artistId}/subscriptionTiers/${opts.tierId}`
  );
}

export function useDeleteSubscriptionTierMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: deleteSubscriptionTier,
    async onSuccess(_, { artistId }) {
      await client.invalidateQueries({
        queryKey: [
          "fetchManagedArtistSubscriptionTiers",
          { artistId },
          QUERY_KEY_TRACK_GROUPS,
        ],
      });
    },
  });
}

export type ArtistSubscriber = {
  id: number;
  user: User;
  createdAt: string;
  amount: number;
  artistSubscriptionTier: ArtistSubscriptionTier;
  artistUserSubscriptionCharges?: {
    id: string;
    transactionId?: string;
    transaction?: {
      platformCut: number | null;
      stripeCut: number | null;
      paymentStatus: "PENDING" | "COMPLETED" | "FAILED";
    } | null;
  }[];
};

const fetchManageArtistSubscribers: QueryFunction<
  { results: ArtistSubscriber[] },
  ["fetchManageArtistSubscribers", { artistId?: number }, ...any]
> = ({ queryKey: [_, { artistId }], signal }) => {
  return api.get(`v1/manage/artists/${artistId}/subscribers`, { signal });
};

export function queryManageArtistSubscribers(opts: { artistId?: number }) {
  return queryOptions({
    queryKey: ["fetchManageArtistSubscribers", opts, QUERY_KEY_ARTISTS],
    queryFn: fetchManageArtistSubscribers,
    // artistId is undefined until the parent artist query resolves; without
    // this the request goes out as ".../artists/undefined/subscribers".
    enabled: !!opts.artistId,
  });
}

export type SubscriptionPayouts = {
  paidSubscriptions: number;
  onOtherAccounts: number;
};

const fetchSubscriptionPayouts: QueryFunction<
  SubscriptionPayouts,
  ["fetchSubscriptionPayouts", { artistId: number }, ...any]
> = ({ queryKey: [_, { artistId }], signal }) =>
  api
    .get<{
      result: SubscriptionPayouts;
    }>(`v1/manage/artists/${artistId}/subscriptionPayouts`, { signal })
    .then((r) => r.result);

export function querySubscriptionPayouts(artistId: number) {
  return queryOptions({
    queryKey: ["fetchSubscriptionPayouts", { artistId }, QUERY_KEY_ARTISTS],
    queryFn: fetchSubscriptionPayouts,
  });
}

async function cancelArtistSubscriber(opts: {
  artistId: number;
  subscriptionId: number;
}) {
  return api.del(
    `v1/manage/artists/${opts.artistId}/subscribers/${opts.subscriptionId}`
  );
}

export function useCancelArtistSubscriberMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: cancelArtistSubscriber,
    async onSuccess(_, { artistId }) {
      await client.invalidateQueries({
        queryKey: ["fetchManageArtistSubscribers", { artistId }],
      });
    },
  });
}

export type ArtistQueryOptions = {
  skip?: number;
  take?: number;
  orderBy?: "random";
  name?: string;
  isLabel?: boolean;
  locationSlug?: string;
  includeUnpublished?: boolean;
  hasSubscriptions?: boolean;
  hasFundraiser?: boolean;
};

const fetchArtists: QueryFunction<
  { results: Artist[]; total?: number },
  ["fetchArtists", ArtistQueryOptions, ...any]
> = ({
  queryKey: [
    _,
    {
      skip,
      take,
      orderBy,
      name,
      locationSlug,
      isLabel,
      includeUnpublished,
      hasSubscriptions,
      hasFundraiser,
    },
  ],
  signal,
}) => {
  const params = new URLSearchParams();
  if (skip) params.append("skip", String(skip));
  if (take) params.append("take", String(take));
  if (orderBy) params.append("orderBy", orderBy);
  if (name) params.append("name", name);
  if (locationSlug) params.append("locationSlug", locationSlug);
  if (isLabel !== undefined) params.append("isLabel", String(isLabel));
  if (includeUnpublished) params.append("includeUnpublished", "true");
  if (hasSubscriptions) params.append("hasSubscriptions", "true");
  if (hasFundraiser) params.append("hasFundraiser", "true");

  return api.get(`v1/artists?${params}`, { signal });
};

export function queryArtists(opts: ArtistQueryOptions) {
  return queryOptions({
    queryKey: ["fetchArtists", opts, QUERY_KEY_ARTISTS],
    queryFn: fetchArtists,
  });
}

async function setFollowEmails({
  artistId,
  receiveEmail,
}: {
  artistId: number;
  receiveEmail: boolean;
}) {
  await api.put(`v1/artists/${artistId}/follow`, { receiveEmail });
}

export function useFollowEmailsMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: setFollowEmails,
    onSuccess() {
      client.invalidateQueries({
        predicate: (query) => queryKeyIncludes(query, QUERY_KEY_AUTH),
      });
    },
  });
}
