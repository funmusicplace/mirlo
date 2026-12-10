import prisma from "@mirlo/prisma";
import { Prisma, YearGridKind } from "@mirlo/prisma/client";
import {
  compact,
  flatMap,
  groupBy,
  intersection,
  keyBy,
  max,
  min,
  orderBy,
  sumBy,
  uniq,
} from "lodash";

import { serializeProfile } from "../serializers/artist";
import { processSingleTrackGroup } from "../serializers/trackGroup";

import { whereForVisibleProfile } from "./artist";
import { trackGroupArtistsInclude } from "./releaseArtists";
import { whereForPublishedTrackGroups } from "./trackGroup";

export type SupportSource =
  | "purchase"
  | "free"
  | "merch"
  | "tip"
  | "subscription"
  | "pledge"
  | "favorite"
  | "download"
  | "play";

export type Support = {
  profileIds: number[];
  trackGroupId?: number;
  source: SupportSource;
  paid: boolean;
  at: Date;
  lastAt?: Date;
  plays?: number;
};

const releaseOwnersSelect = {
  id: true,
  profileId: true,
  trackGroupArtists: { select: { profileId: true } },
} satisfies Prisma.TrackGroupSelect;

type ReleaseOwners = Prisma.TrackGroupGetPayload<{
  select: typeof releaseOwnersSelect;
}>;

const isPaid = (transaction?: { amount: number } | null) =>
  (transaction?.amount ?? 0) > 0;

const releaseSupport = (
  trackGroup: ReleaseOwners,
  source: SupportSource,
  paid: boolean,
  at: Date
): Support => ({
  profileIds: compact(
    uniq([
      trackGroup.profileId,
      ...trackGroup.trackGroupArtists.map((a) => a.profileId),
    ])
  ),
  trackGroupId: trackGroup.id,
  source,
  paid,
  at,
});

const purchaseSupport = (
  trackGroup: ReleaseOwners,
  transaction: { amount: number } | null,
  at: Date
) => {
  const paid = isPaid(transaction);
  return releaseSupport(trackGroup, paid ? "purchase" : "free", paid, at);
};

const yearRange = (year?: number) =>
  year === undefined
    ? undefined
    : {
        gte: new Date(Date.UTC(year, 0, 1)),
        lt: new Date(Date.UTC(year + 1, 0, 1)),
      };

const amountSelect = { select: { amount: true } };

export const findSupport = async (
  userId: number,
  year?: number
): Promise<Support[]> => {
  const during = yearRange(year);
  const [
    releasePurchases,
    trackPurchases,
    merchPurchases,
    tips,
    subscriptions,
    pledges,
    favorites,
    downloads,
    plays,
  ] = await Promise.all([
    prisma.userTrackGroupPurchase.findMany({
      where: { userId, createdAt: during },
      select: {
        createdAt: true,
        transaction: amountSelect,
        trackGroup: { select: releaseOwnersSelect },
      },
    }),
    prisma.userTrackPurchase.findMany({
      where: { userId, datePurchased: during },
      select: {
        datePurchased: true,
        transaction: amountSelect,
        track: { select: { trackGroup: { select: releaseOwnersSelect } } },
      },
    }),
    prisma.merchPurchase.findMany({
      where: { userId, createdAt: during },
      select: {
        createdAt: true,
        transaction: amountSelect,
        merch: { select: { profileId: true } },
      },
    }),
    prisma.userProfileTip.findMany({
      where: { userId, datePurchased: during },
      select: {
        profileId: true,
        datePurchased: true,
        transaction: amountSelect,
      },
    }),
    prisma.profileUserSubscription.findMany({
      where: {
        userId,
        ...(during && {
          createdAt: { lt: during.lt },
          deletedAt: {},
          OR: [{ deletedAt: null }, { deletedAt: { gte: during.gte } }],
        }),
      },
      select: {
        amount: true,
        createdAt: true,
        profileSubscriptionTier: { select: { profileId: true } },
      },
    }),
    prisma.fundraiserPledge.findMany({
      where: { userId, createdAt: during, cancelledAt: null },
      select: {
        createdAt: true,
        paidAt: true,
        fundraiser: {
          select: {
            profileId: true,
            trackGroups: { select: releaseOwnersSelect },
          },
        },
      },
    }),
    prisma.userTrackFavorite.findMany({
      where: { userId, createdAt: during },
      select: {
        createdAt: true,
        track: { select: { trackGroup: { select: releaseOwnersSelect } } },
      },
    }),
    prisma.trackGroupDownload.findMany({
      where: { userId, createdAt: during },
      distinct: ["trackGroupId"],
      orderBy: { createdAt: "asc" },
      select: {
        createdAt: true,
        trackGroup: { select: releaseOwnersSelect },
      },
    }),
    prisma.trackPlay.groupBy({
      by: ["trackId"],
      where: { userId, createdAt: during },
      _min: { createdAt: true },
      _max: { createdAt: true },
      _count: { _all: true },
    }),
  ]);

  const playsByTrack = keyBy(plays, "trackId");
  const playedTracks = await prisma.track.findMany({
    where: { id: { in: plays.map((p) => p.trackId) } },
    select: { id: true, trackGroup: { select: releaseOwnersSelect } },
  });

  return [
    ...releasePurchases.map((p) =>
      purchaseSupport(p.trackGroup, p.transaction, p.createdAt)
    ),
    ...trackPurchases.map((p) =>
      purchaseSupport(p.track.trackGroup, p.transaction, p.datePurchased)
    ),
    ...merchPurchases.map(
      (p): Support => ({
        profileIds: [p.merch.profileId],
        source: "merch",
        paid: isPaid(p.transaction),
        at: p.createdAt,
      })
    ),
    ...tips.map(
      (t): Support => ({
        profileIds: [t.profileId],
        source: "tip",
        paid: isPaid(t.transaction),
        at: t.datePurchased,
      })
    ),
    ...subscriptions.map(
      (s): Support => ({
        profileIds: [s.profileSubscriptionTier.profileId],
        source: "subscription",
        paid: isPaid(s),
        at: max([s.createdAt, during?.gte]) ?? s.createdAt,
      })
    ),
    ...flatMap(pledges, (p): Support[] => [
      {
        profileIds: [p.fundraiser.profileId],
        source: "pledge",
        paid: !!p.paidAt,
        at: p.createdAt,
      },
      ...p.fundraiser.trackGroups.map((tg) =>
        releaseSupport(tg, "pledge", !!p.paidAt, p.createdAt)
      ),
    ]),
    ...favorites.map((f) =>
      releaseSupport(f.track.trackGroup, "favorite", false, f.createdAt)
    ),
    ...downloads.map((d) =>
      releaseSupport(d.trackGroup, "download", false, d.createdAt)
    ),
    ...playedTracks.map((track) => {
      const play = playsByTrack[track.id];
      return {
        ...releaseSupport(
          track.trackGroup,
          "play",
          false,
          play._min.createdAt ?? new Date(0)
        ),
        lastAt: play._max.createdAt ?? undefined,
        plays: play._count._all,
      };
    }),
  ];
};

export const summarizeSupport = (rows: Support[]) => ({
  paid: rows.some((r) => r.paid),
  sources: uniq(rows.map((r) => r.source)),
  plays: sumBy(rows, (r) => r.plays ?? 0),
  firstAt: new Date(min(rows.map((r) => r.at.getTime())) ?? 0),
  lastAt: new Date(max(rows.map((r) => (r.lastAt ?? r.at).getTime())) ?? 0),
});

const byLastAt = (r: { lastAt: Date }) => r.lastAt.getTime();

export const findVisibleProfiles = (
  ids: number[],
  where?: Prisma.ProfileWhereInput
) =>
  prisma.profile.findMany({
    where: {
      ...whereForVisibleProfile(),
      ...where,
      id: { in: ids },
      type: { not: "LISTENER" },
    },
    include: { avatar: true },
  });

export const findPublishedReleases = (ids: number[]) =>
  prisma.trackGroup.findMany({
    where: { ...whereForPublishedTrackGroups(), id: { in: ids } },
    include: {
      trackGroupArtists: trackGroupArtistsInclude,
      profile: true,
      cover: true,
    },
  });

const findSupportedArtists = (userId: number, support: Support[]) =>
  findVisibleProfiles(uniq(flatMap(support, "profileIds")), {
    userId: { not: userId },
  });

const releaseIdsOf = (support: Support[]) =>
  compact(uniq(support.map((s) => s.trackGroupId)));

export const findSupportedItemIds = async (
  userId: number,
  year: number,
  kind: YearGridKind
) => {
  const support = await findSupport(userId, year);
  const profileIds = (await findSupportedArtists(userId, support)).map(
    (p) => p.id
  );
  if (kind === "ARTISTS") {
    return profileIds;
  }
  const byArtists = support.filter(
    (s) => intersection(s.profileIds, profileIds).length > 0
  );
  return (await findPublishedReleases(releaseIdsOf(byArtists))).map(
    (tg) => tg.id
  );
};

export const findSupportedProfiles = async (userId: number, year?: number) => {
  const support = await findSupport(userId, year);

  const [profiles, trackGroups] = await Promise.all([
    findSupportedArtists(userId, support),
    findPublishedReleases(releaseIdsOf(support)),
  ]);
  const trackGroupsById = keyBy(trackGroups, "id");

  return orderBy(
    profiles.map((profile) => {
      const rows = support.filter((s) => s.profileIds.includes(profile.id));
      const rowsByRelease = groupBy(
        rows.filter((r) => r.trackGroupId && trackGroupsById[r.trackGroupId]),
        "trackGroupId"
      );
      const releases = orderBy(
        Object.entries(rowsByRelease).map(([trackGroupId, releaseRows]) => ({
          trackGroup: processSingleTrackGroup(trackGroupsById[trackGroupId]),
          ...summarizeSupport(releaseRows),
        })),
        byLastAt,
        "desc"
      );
      return {
        profile: serializeProfile(profile),
        ...summarizeSupport(rows),
        releases,
      };
    }),
    byLastAt,
    "desc"
  );
};
