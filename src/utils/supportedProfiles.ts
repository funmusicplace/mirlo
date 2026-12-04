import prisma from "@mirlo/prisma";
import { Prisma } from "@mirlo/prisma/client";
import { compact, flatMap, max, min, orderBy, sumBy, uniq } from "lodash";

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
  | "play";

export type Support = {
  profileIds: number[];
  trackGroupId?: number;
  source: SupportSource;
  paid: boolean;
  at: Date;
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
      where: { userId, createdAt: during && { lt: during.lt } },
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
    prisma.trackPlay.groupBy({
      by: ["trackId"],
      where: { userId, createdAt: during },
      _max: { createdAt: true },
      _count: { _all: true },
    }),
  ]);

  const playedTracks = await prisma.track.findMany({
    where: { id: { in: plays.map((p) => p.trackId) } },
    select: { id: true, trackGroup: { select: releaseOwnersSelect } },
  });

  return [
    ...releasePurchases.map((p) => {
      const paid = isPaid(p.transaction);
      return releaseSupport(
        p.trackGroup,
        paid ? "purchase" : "free",
        paid,
        p.createdAt
      );
    }),
    ...trackPurchases.map((p) => {
      const paid = isPaid(p.transaction);
      return releaseSupport(
        p.track.trackGroup,
        paid ? "purchase" : "free",
        paid,
        p.datePurchased
      );
    }),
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
        paid: s.amount > 0,
        at: s.createdAt,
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
    ...playedTracks.map((track) => {
      const play = plays.find((p) => p.trackId === track.id);
      return {
        ...releaseSupport(
          track.trackGroup,
          "play",
          false,
          play?._max.createdAt ?? new Date(0)
        ),
        plays: play?._count._all ?? 0,
      };
    }),
  ];
};

export const summarizeSupport = (rows: Support[]) => ({
  paid: rows.some((r) => r.paid),
  sources: uniq(rows.map((r) => r.source)),
  plays: sumBy(rows, (r) => r.plays ?? 0),
  firstAt: new Date(min(rows.map((r) => r.at.getTime())) ?? 0),
  lastAt: new Date(max(rows.map((r) => r.at.getTime())) ?? 0),
});

const byLastAt = (r: { lastAt: Date }) => r.lastAt.getTime();

export const findSupportedProfiles = async (userId: number, year?: number) => {
  const support = await findSupport(userId, year);

  const [profiles, trackGroups] = await Promise.all([
    prisma.profile.findMany({
      where: {
        ...whereForVisibleProfile(),
        id: { in: uniq(flatMap(support, "profileIds")) },
        isListenerProfile: false,
        userId: { not: userId },
      },
      include: { avatar: true },
    }),
    prisma.trackGroup.findMany({
      where: {
        ...whereForPublishedTrackGroups(),
        id: { in: compact(uniq(support.map((s) => s.trackGroupId))) },
      },
      include: {
        trackGroupArtists: trackGroupArtistsInclude,
        profile: true,
        cover: true,
      },
    }),
  ]);

  return orderBy(
    profiles.map((profile) => {
      const rows = support.filter((s) => s.profileIds.includes(profile.id));
      const releases = orderBy(
        trackGroups
          .filter((tg) => rows.some((r) => r.trackGroupId === tg.id))
          .map((tg) => ({
            trackGroup: processSingleTrackGroup(tg),
            ...summarizeSupport(rows.filter((r) => r.trackGroupId === tg.id)),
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
