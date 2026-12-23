import { randomUUID } from "crypto";

import prisma from "@mirlo/prisma";
import {
  TrackAudio,
  Track,
  Prisma,
  User,
  UploadState,
  NotificationType,
} from "@mirlo/prisma/client";
import { DefaultArgs } from "@prisma/client/runtime/client";
import archiver from "archiver";
import { Response } from "express";

import { sendReleaseToActivityPubFollowers } from "../activityPub/federation";
import { logger } from "../logger";
import { BULK_MAIL_PRIORITY, sendMailQueue } from "../queues/send-mail-queue";
import { processSingleTrackGroup } from "../serializers/trackGroup";

import {
  findProfileIdForURLSlug,
  whereForAllProfilesUserCanEdit,
  whereForVisibleProfile,
} from "./artist";
import { FormatOptions } from "./audioFormats";
import { sendBasecampAMessage } from "./basecamp";
import { deleteDownloadableContent } from "./content";
import { AppError } from "./error";
import { generateUniqueSlug } from "./generateSlug";
import { getClient } from "./getClient";
import { merchImagesInclude, publicMerchArgs } from "./merch";
import { doesTrackBelongToUser, doesTrackGroupBelongToUser } from "./ownership";
import { paymentAccountsSelect } from "./payments/paymentAccount";
import { clearImageSlot } from "./pendingImage";
import {
  normalizeArtistName,
  trackGroupArtistsInclude,
} from "./releaseArtists";
import { streamOriginalAudio } from "./storage";
import { grantReleaseToExistingSubscribers } from "./subscriptionTier";
import { deleteTrack } from "./tracks";
import { removeOwnedFromWishlist } from "./wishlistOwned";

export type AutomaticallyReceivedAlbumEmailType = {
  trackGroup: {
    id: number;
    title: string | null;
    urlSlug: string;
    artist: {
      urlSlug: string;
    };
  };
  artist: {
    id: number;
    name: string;
  };
  host: string;
  client: string;
};

export const grantReleaseToAutoPurchaseTiers = async (
  trackGroupId: number,
  { emailSubscribers = true }: { emailSubscribers?: boolean } = {}
) => {
  const trackGroup = await prisma.trackGroup.findFirst({
    where: {
      id: trackGroupId,
      ...whereForPublishedTrackGroups(),
      hideFromSearch: undefined,
    },
    include: { profile: true, trackGroupArtists: trackGroupArtistsInclude },
  });
  if (!trackGroup) return;

  const tiers = await prisma.profileSubscriptionTier.findMany({
    where: {
      autoPurchaseAlbums: true,
      OR: [
        { profileId: trackGroup.profileId },
        {
          profile: {
            user: {
              artistLabels: {
                some: {
                  artistId: trackGroup.profileId,
                  isLabelApproved: true,
                  isArtistApproved: true,
                },
              },
            },
          },
        },
      ],
    },
    include: { profile: true },
  });

  const client = await getClient();

  for (const tier of tiers) {
    const granted = await grantReleaseToExistingSubscribers({
      tierId: tier.id,
      trackGroupId,
    });
    logger.info(
      `grantReleaseToAutoPurchaseTiers: granted trackGroup ${trackGroupId} to ${granted.length} subscribers of tier ${tier.id}`
    );
    if (!emailSubscribers) {
      continue;
    }

    const users = await prisma.user.findMany({
      where: { id: { in: granted.map((purchase) => purchase.userId) } },
      select: { email: true },
    });

    for (const user of users) {
      await sendMailQueue.add(
        "send-mail",
        {
          template: "automatically-received-album",
          message: { to: user.email },
          locals: {
            trackGroup: processSingleTrackGroup(trackGroup),
            artist: { id: tier.profile.id, name: tier.profile.name },
            host: process.env.API_DOMAIN,
            client: client.applicationUrl,
          } as AutomaticallyReceivedAlbumEmailType,
        },
        { priority: BULK_MAIL_PRIORITY }
      );
    }
  }
};

export const notifyFollowersOfNewAlbum = async (trackGroup: {
  id: number;
  profileId: number;
  isPreorder: boolean;
  notifiedFollowersAt: Date | null;
}) => {
  if (trackGroup.notifiedFollowersAt) return;

  await prisma.trackGroup.update({
    where: { id: trackGroup.id },
    data: { notifiedFollowersAt: new Date() },
  });

  try {
    await sendReleaseToActivityPubFollowers(trackGroup.id);
  } catch (e) {
    logger.error(
      `notifyFollowersOfNewAlbum: failed to send trackGroup ${trackGroup.id} to ActivityPub followers: ${e}`
    );
  }

  try {
    await grantReleaseToAutoPurchaseTiers(trackGroup.id);
  } catch (e) {
    logger.error(
      `notifyFollowersOfNewAlbum: failed to grant trackGroup ${trackGroup.id} to auto-purchase tiers: ${e}`
    );
  }

  const artistFollowers = await prisma.profileUserSubscription.findMany({
    where: {
      profileSubscriptionTier: { profileId: trackGroup.profileId },
    },
  });

  if (artistFollowers.length === 0) return;

  await prisma.notification.createMany({
    data: artistFollowers.map((follower) => ({
      userId: follower.userId,
      trackGroupId: trackGroup.id,
      notificationType: trackGroup.isPreorder
        ? "NEW_ARTIST_PREORDER"
        : "NEW_ARTIST_ALBUM",
    })),
  });
};

export const finalizeTrackGroupPublication = async (
  trackGroup: {
    id: number;
    publishedAt: Date | null;
    releaseDate: Date | null;
  },
  publishedAt: Date
) => {
  const data: Prisma.TrackGroupUpdateInput = {};
  if (
    !trackGroup.publishedAt ||
    trackGroup.publishedAt.getTime() !== publishedAt.getTime()
  ) {
    data.publishedAt = publishedAt;
  }
  if (!trackGroup.releaseDate) {
    data.releaseDate = publishedAt;
  }

  const updated =
    Object.keys(data).length > 0
      ? await prisma.trackGroup.update({
          where: { id: trackGroup.id },
          data,
          include: {
            trackGroupArtists: trackGroupArtistsInclude,
            profile: true,
          },
        })
      : await prisma.trackGroup.findUniqueOrThrow({
          where: { id: trackGroup.id },
          include: {
            trackGroupArtists: trackGroupArtistsInclude,
            profile: true,
          },
        });

  if (updated.isPublic) {
    await notifyFollowersOfNewAlbum(updated);
  }

  return updated;
};

export const whereForPublishedTrackGroups = (opts?: {
  includePrivate?: boolean;
}): Prisma.TrackGroupWhereInput => {
  return {
    publishedAt: { lte: new Date() },
    isHiddenTrackGroupForSongDrafts: false,
    adminEnabled: true,
    ...(opts?.includePrivate ? {} : { isPublic: true }),
    profile: {
      enabled: true,
      deletedAt: null,
      user: { canCreateArtists: true, deletedAt: null },
    },
    hideFromSearch: false,
    deletedAt: null,
    cover: {
      url: {
        isEmpty: false,
      },
    },
  };
};

export const whereForVisibleTrackGroup = (): Prisma.TrackGroupWhereInput => ({
  adminEnabled: true,
  deletedAt: null,
  profile: whereForVisibleProfile(),
});

export const whereForTrackGroupVisibleTo = (user?: {
  id: number;
  isAdmin?: boolean | null;
}): Prisma.TrackGroupWhereInput =>
  user?.isAdmin
    ? {}
    : {
        ...whereForVisibleTrackGroup(),
        OR: [
          { publishedAt: { lte: new Date() } },
          { isHiddenTrackGroupForSongDrafts: true },
          ...(user
            ? [
                { profile: whereForAllProfilesUserCanEdit(user.id) },
                { paymentToUserId: user.id },
              ]
            : []),
        ],
      };

export const whereForPurchasableTrackGroup =
  (): Prisma.TrackGroupWhereInput => ({
    ...whereForVisibleTrackGroup(),
    publishedAt: { lte: new Date() },
    isHiddenTrackGroupForSongDrafts: false,
    isGettable: true,
  });

export const deleteTrackGroupCover = (trackGroupId: number) =>
  clearImageSlot("COVER", trackGroupId);

/**
 * We use our own custom function to handle this until we
 * can figure out a way to soft delete cascade. Maybe
 * we can't?
 *
 * @param trackGroupId
 */
export const deleteTrackGroup = async (
  trackGroupId: number,
  deleteAll?: boolean
) => {
  await deleteTrackGroupCover(Number(trackGroupId));

  // Pledges are linked by fundraiser, not trackGroup. Cancel the unpaid ones
  // so they can't be charged after the release is gone.
  const trackGroup = await prisma.trackGroup.findFirst({
    where: { id: Number(trackGroupId) },
    select: { fundraiserId: true },
  });

  if (trackGroup?.fundraiserId) {
    await prisma.fundraiserPledge.updateMany({
      where: {
        fundraiserId: trackGroup.fundraiserId,
        paidAt: null,
        cancelledAt: null,
      },
      data: { cancelledAt: new Date() },
    });
  }

  await prisma.trackGroupTag.deleteMany({
    where: {
      trackGroupId,
    },
  });

  const downloadableContents =
    await prisma.trackGroupDownloadableContent.findMany({
      where: {
        trackGroupId,
      },
    });

  await Promise.all(
    downloadableContents.map((dc) =>
      deleteDownloadableContent(dc.downloadableContentId)
    )
  );

  await prisma.trackGroup.delete({
    where: {
      id: Number(trackGroupId),
    },
  });

  if (deleteAll) {
    const tracks = await prisma.track.findMany({
      where: {
        trackGroupId,
      },
    });

    await Promise.all(tracks.map(async (track) => await deleteTrack(track.id)));
  }
};

export const alreadyReleasedData = (alreadyReleased: unknown) => {
  if (alreadyReleased !== undefined && typeof alreadyReleased !== "boolean") {
    throw new AppError({
      httpCode: 400,
      description: "alreadyReleased must be a boolean",
    });
  }
  return alreadyReleased ? { notifiedFollowersAt: new Date() } : {};
};

export const isTrackGroupSlugTaken = async (
  urlSlug: string,
  profileId: number,
  exceptTrackGroupId?: number
) =>
  !!(await prisma.trackGroup.findFirst({
    where: {
      profileId,
      urlSlug,
      deletedAt: {},
      ...(exceptTrackGroupId ? { id: { not: exceptTrackGroupId } } : {}),
    },
    select: { id: true },
  }));

export const findFreeTrackGroupSlug = (urlSlug: string, profileId: number) =>
  generateUniqueSlug(urlSlug, "untitled", (candidate) =>
    isTrackGroupSlugTaken(candidate, profileId)
  );

export const findTrackGroupIdForSlug = async (
  trackGroupIdOrSlug: string,
  artistId?: string
) => {
  let foundtrackGroupId: number | undefined = Number(trackGroupIdOrSlug);

  if (
    Number.isNaN(foundtrackGroupId) ||
    (Number.isFinite(+foundtrackGroupId) && artistId)
  ) {
    if (!artistId) {
      throw new Error(
        "Searching for a TrackGroup by slug requires an artistId"
      );
    }
    const parsedArtistId = await findProfileIdForURLSlug(artistId);

    if (parsedArtistId) {
      const trackGroup = await prisma.trackGroup.findFirst({
        where: {
          urlSlug: { equals: trackGroupIdOrSlug, mode: "insensitive" },
          profileId: parsedArtistId,
        },
      });
      foundtrackGroupId = trackGroup ? trackGroup.id : undefined;
    } else {
      logger.info(
        `findTrackGroupIdForSlug: returning undefined for trackGroupId: ${trackGroupIdOrSlug}, profileId: ${artistId}`
      );
      return undefined;
    }
  } else {
    foundtrackGroupId = Number(trackGroupIdOrSlug);
  }

  return foundtrackGroupId;
};

export const MAX_RELEASE_ARTISTS = 20;
export const MAX_RELEASE_ARTIST_NAME_LENGTH = 200;

type RequestedTrackGroupArtist = {
  id: string | null;
  artistName: string;
  profileId: number | null;
};

const parseTrackGroupArtists = (
  entries: { id?: unknown; artistName?: unknown; artistId?: unknown }[]
): RequestedTrackGroupArtist[] =>
  entries
    .map((entry) => ({
      id: typeof entry?.id === "string" ? entry.id : null,
      artistName:
        typeof entry?.artistName === "string" ? entry.artistName.trim() : "",
      profileId: Number.isInteger(entry?.artistId)
        ? (entry.artistId as number)
        : null,
    }))
    .filter((entry) => entry.artistName !== "");

export const assertValidTrackGroupArtists = (entries: unknown) => {
  if (!Array.isArray(entries)) {
    return;
  }
  const requested = parseTrackGroupArtists(entries);
  if (
    requested.length > MAX_RELEASE_ARTISTS ||
    requested.some(
      (entry) => entry.artistName.length > MAX_RELEASE_ARTIST_NAME_LENGTH
    )
  ) {
    throw new AppError({
      httpCode: 400,
      description: `A release can credit up to ${MAX_RELEASE_ARTISTS} artists, with names of up to ${MAX_RELEASE_ARTIST_NAME_LENGTH} characters`,
    });
  }
};

const resolveTrackGroupArtistLinks = async (
  requested: RequestedTrackGroupArtist[],
  storedProfileIds: Set<number>,
  userId: number
) => {
  const requestedProfileIds = requested
    .map((entry) => entry.profileId)
    .filter((id): id is number => id !== null);
  const [existingProfiles, editableProfiles] = await Promise.all([
    prisma.profile.findMany({
      where: { id: { in: requestedProfileIds } },
      select: { id: true, name: true },
    }),
    prisma.profile.findMany({
      where: {
        id: { in: requestedProfileIds },
        ...whereForAllProfilesUserCanEdit(userId),
      },
      select: { id: true },
    }),
  ]);
  const profileNames = new Map(
    existingProfiles.map((profile) => [profile.id, profile.name])
  );
  const editableIds = new Set(editableProfiles.map((profile) => profile.id));
  return requested.map((entry) => {
    const { profileId } = entry;
    const canLink =
      profileId !== null &&
      profileNames.has(profileId) &&
      (storedProfileIds.has(profileId) || editableIds.has(profileId));
    return canLink
      ? {
          ...entry,
          artistName: profileNames.get(profileId) || entry.artistName,
        }
      : { ...entry, profileId: null };
  });
};

const dedupeTrackGroupArtists = (entries: RequestedTrackGroupArtist[]) => {
  const linkedNames = new Set(
    entries
      .filter((entry) => entry.profileId !== null)
      .map((entry) => normalizeArtistName(entry.artistName))
  );
  const seenProfileIds = new Set<number>();
  const seenNames = new Set<string>();
  return entries.filter((entry) => {
    if (entry.profileId !== null) {
      if (seenProfileIds.has(entry.profileId)) {
        return false;
      }
      seenProfileIds.add(entry.profileId);
      return true;
    }
    const name = normalizeArtistName(entry.artistName);
    if (linkedNames.has(name) || seenNames.has(name)) {
      return false;
    }
    seenNames.add(name);
    return true;
  });
};

const matchCurrentTrackGroupArtists = <
  Row extends { id: string; artistName: string; profileId: number | null },
>(
  entries: RequestedTrackGroupArtist[],
  current: Row[]
) => {
  const claimed = new Set<string>();
  const currentIds = new Set(current.map((row) => row.id));
  const matches: (Row | undefined)[] = entries.map((entry) => {
    if (entry.id && currentIds.has(entry.id) && !claimed.has(entry.id)) {
      claimed.add(entry.id);
      return current.find((row) => row.id === entry.id);
    }
    return undefined;
  });
  return entries.map((entry, index) => {
    if (matches[index]) {
      return matches[index];
    }
    const row = current.find(
      (candidate) =>
        !claimed.has(candidate.id) &&
        (entry.profileId !== null
          ? candidate.profileId === entry.profileId
          : candidate.profileId === null &&
            normalizeArtistName(candidate.artistName) ===
              normalizeArtistName(entry.artistName))
    );
    if (row) {
      claimed.add(row.id);
    }
    return row;
  });
};

export const updateTrackGroupArtists = async (
  trackGroupId: number,
  entries: unknown,
  userId: number
) => {
  if (!Array.isArray(entries)) {
    return false;
  }
  const current = await prisma.trackGroupArtist.findMany({
    where: { trackGroupId },
    orderBy: { order: "asc" },
  });
  const storedProfileIds = new Set(
    current
      .map((row) => row.profileId)
      .filter((id): id is number => id !== null)
  );
  const next = dedupeTrackGroupArtists(
    await resolveTrackGroupArtistLinks(
      parseTrackGroupArtists(entries),
      storedProfileIds,
      userId
    )
  );
  const unchanged =
    current.length === next.length &&
    current.every(
      (row, index) =>
        row.artistName === next[index].artistName &&
        row.profileId === next[index].profileId
    );
  if (unchanged) {
    return false;
  }
  const matches = matchCurrentTrackGroupArtists(next, current);
  const kept = new Set<string>();
  const updates: Prisma.PrismaPromise<unknown>[] = [];
  const creates: Prisma.TrackGroupArtistCreateManyInput[] = [];
  next.forEach((entry, order) => {
    const row = matches[order];
    if (row && row.profileId === entry.profileId) {
      kept.add(row.id);
      updates.push(
        prisma.trackGroupArtist.updateMany({
          where: { id: row.id, trackGroupId },
          data: { artistName: entry.artistName, order },
        })
      );
      return;
    }
    creates.push({
      ...(row ? { id: row.id } : {}),
      trackGroupId,
      artistName: entry.artistName,
      profileId: entry.profileId,
      order,
    });
  });
  await prisma.$transaction([
    prisma.trackGroupArtist.deleteMany({
      where: {
        trackGroupId,
        id: {
          in: current.filter((row) => !kept.has(row.id)).map((row) => row.id),
        },
      },
    }),
    ...updates,
    prisma.trackGroupArtist.createMany({ data: creates, skipDuplicates: true }),
  ]);
  return true;
};

export const trackGroupSingleInclude = (options: {
  loggedInUserId?: number;
  ownerId?: number;
}) => {
  return {
    tracks: {
      where: {
        deletedAt: null,
        ...(options.ownerId
          ? {}
          : {
              audio: {
                uploadState: "SUCCESS",
              },
            }),
      },
      omit: {
        metadata: true,
      },
      include: {
        audio: true,
        trackArtists: true,
        license: true,
        image: true,
        ...(options.loggedInUserId
          ? {
              userTrackPurchases: {
                where: {
                  userId: options.loggedInUserId,
                },
                select: {
                  userId: true,
                },
              },
            }
          : {}),
      },
      orderBy: { order: "asc" },
    },
    trackGroupArtists: trackGroupArtistsInclude,
    paymentToUser: {
      select: {
        id: true,
        name: true,
        urlSlug: true,
        currency: true,
        ...paymentAccountsSelect,
      },
    },
    downloadableContent: {
      include: {
        downloadableContent: true,
      },
    },
    _count: subscriptionTierReleasesCount,
    subscriptionTierReleases: {
      where: { tier: { deletedAt: null, hiddenAt: null } },
      select: {
        tier: {
          select: {
            profile: { select: { id: true, urlSlug: true, name: true } },
          },
        },
      },
    },
    profile: {
      include: {
        user: {
          select: { currency: true, ...paymentAccountsSelect },
        },
        paymentToUser: { select: paymentAccountsSelect },
        artistLabels: {
          include: {
            labelUser: {
              select: {
                id: true,
                name: true,
                urlSlug: true,
                profiles: {
                  where: { type: "LABEL" },
                  select: { name: true, urlSlug: true, id: true },
                },
              },
            },
          },
        },
      },
    },
    merch: {
      where: { ...publicMerchArgs.where, profile: whereForVisibleProfile() },
      include: {
        images: merchImagesInclude,
        shippingDestinations: true,
        optionTypes: { include: { options: true } },
      },
    },
    fundraiser: true,
    tags: {
      include: { tag: true },
    },
    cover: true,
    ...(options.loggedInUserId
      ? {
          userTrackGroupPurchases: {
            where: { userId: options.loggedInUserId },
            select: {
              userId: true,
            },
          },
        }
      : {}),
  } satisfies Prisma.TrackGroupInclude<DefaultArgs>;
};

export type { FormatOptions };

export async function buildZipFileForPath(
  tracks: (Track & {
    audio: TrackAudio | null;
  })[],
  format: FormatOptions = "flac",
  res: Response
) {
  return new Promise(async (resolve: (value?: unknown) => void, reject) => {
    const archive = archiver("zip", {
      zlib: { level: 9 }, // Sets the compression level.
    });

    // good practice to catch warnings (ie stat failures and other non-blocking errors)
    archive.on("warning", function (err) {
      if (err.code === "ENOENT") {
        // log warning
      } else {
        // throw error
        throw err;
      }
    });

    // good practice to catch this error explicitly
    archive.on("error", function (err) {
      throw err;
    });

    archive.on("finish", () => {
      resolve();
    });

    archive.pipe(res);

    for (let i = 0; i < tracks.length; i++) {
      const track = tracks[i];
      if (track.title && track.audio) {
        logger.info(
          `${track.audio.id}: Fetching file for tracks ${track.title}`
        );
        const order = track.order ? track.order : i + 1;
        const trackTitle = `${order} - ${track.title}.${format}`;

        logger.info(`${track.audio.id}: Fetching original audio`);
        try {
          const trackStream = await streamOriginalAudio(
            track.audio.id,
            track.audio.fileExtension ?? ""
          );

          if (trackStream) {
            archive.append(trackStream, { name: trackTitle });
            logger.info(
              `${track.audio.id}: Added track to zip file ${track.title}`
            );
          } else {
            logger.error(
              `${track.audio.id}: File not found on backend storage skipping`
            );
          }
        } catch (e) {
          logger.error(
            `${track.audio.id}: File not found on backend storage skipping`
          );
        }
      }
    }
    logger.info("Done compiling zip, putting it on the filesystem");
    archive.finalize();
  });
}

export const registerPurchase = async ({
  userId,
  trackGroupId,
  pricePaid,
  message,
  currencyPaid,
  paymentProcessorKey,
  platformCut = null,
  transactionId,
  proGratis = false,
  notificationType = "USER_BOUGHT_YOUR_ALBUM",
}: {
  userId: number;
  pricePaid: number;
  currencyPaid: string;
  message?: string | null;
  paymentProcessorKey: string | null;
  trackGroupId: number;
  platformCut?: number | null;
  transactionId?: string | null;
  proGratis?: boolean;
  notificationType?: Extract<
    NotificationType,
    "USER_BOUGHT_YOUR_ALBUM" | "USER_REDEEMED_YOUR_ALBUM"
  > | null;
}) => {
  const token = randomUUID();
  logger.info(
    `registerPurchase: userId: ${userId}, trackGroupId: ${trackGroupId}, pricePaid: ${pricePaid}, currencyPaid: ${currencyPaid}, paymentProcessorKey: ${paymentProcessorKey}, platformCut: ${platformCut}, message: ${message}`
  );

  let purchase = await prisma.userTrackGroupPurchase.findFirst({
    where: {
      userId: Number(userId),
      trackGroupId: Number(trackGroupId),
    },
  });

  if (purchase) {
    await prisma.userTrackGroupPurchase.update({
      where: {
        userId_trackGroupId: {
          userId: Number(userId),
          trackGroupId: Number(trackGroupId),
        },
      },
      data: {
        singleDownloadToken: token,
        ...(transactionId ? { userTransactionId: transactionId } : {}),
      },
    });
  }

  if (!purchase) {
    purchase = await prisma.userTrackGroupPurchase.create({
      data: {
        userId: Number(userId),
        trackGroupId: Number(trackGroupId),
        message: message ?? null,
        singleDownloadToken: token,
        userTransactionId: transactionId,
        proGratis,
      },
    });
  }

  if (purchase) {
    await removeOwnedFromWishlist(Number(userId), {
      trackGroupIds: [Number(trackGroupId)],
    });
  }

  const refreshedPurchase = await prisma.userTrackGroupPurchase.findFirst({
    where: {
      userId: Number(userId),
      trackGroupId: Number(trackGroupId),
    },
    include: {
      transaction: true,
      trackGroup: {
        include: {
          profile: true,
          trackGroupArtists: trackGroupArtistsInclude,
        },
      },
      user: {
        select: {
          email: true,
          id: true,
        },
      },
    },
  });

  if (refreshedPurchase && notificationType) {
    await prisma.notification.create({
      data: {
        notificationType,
        userId: refreshedPurchase?.trackGroup.profile.userId,
        relatedUserId: Number(userId),
        trackGroupId: Number(trackGroupId),
        profileId: refreshedPurchase?.trackGroup.profileId,
      },
    });
  }
  return refreshedPurchase;
};

export const registerTrackPurchase = async ({
  userId,
  trackId,
  message,
  transactionId,
}: {
  userId: number;
  trackId: number;
  message?: string | null;
  transactionId: string;
}) => {
  const token = randomUUID();

  await prisma.userTrackPurchase.upsert({
    where: {
      userId_trackId: {
        userId: Number(userId),
        trackId: Number(trackId),
      },
    },
    update: {
      singleDownloadToken: token,
      transactionId,
    },
    create: {
      userId: Number(userId),
      trackId: Number(trackId),
      message: message ?? null,
      singleDownloadToken: token,
      transactionId,
    },
  });

  await removeOwnedFromWishlist(Number(userId), { trackId: Number(trackId) });

  const refreshedPurchase = await prisma.userTrackPurchase.findFirst({
    where: {
      userId: Number(userId),
      trackId: Number(trackId),
    },
    include: {
      track: {
        include: {
          trackGroup: {
            include: {
              profile: true,
            },
          },
        },
      },
      transaction: true,
      user: {
        select: {
          email: true,
          id: true,
        },
      },
    },
  });

  if (refreshedPurchase) {
    await prisma.notification.create({
      data: {
        notificationType: "USER_BOUGHT_YOUR_TRACK",
        userId: refreshedPurchase?.track.trackGroup.profile.userId,
        relatedUserId: Number(userId),
        trackId: Number(trackId),
        trackGroupId: refreshedPurchase?.track.trackGroup.id,
        profileId: refreshedPurchase?.track.trackGroup.profileId,
      },
    });
  }
  return refreshedPurchase;
};

export const subscriptionTierReleasesCount = {
  select: {
    subscriptionTierReleases: { where: { tier: { deletedAt: null } } },
  },
};

export const basicTrackGroupInclude = {
  include: {
    tracks: {
      where: {
        deletedAt: null,
      },
      include: {
        audio: { where: { uploadState: UploadState["SUCCESS"] } },
        trackArtists: true,
        image: true,
      },
    },
    trackGroupArtists: trackGroupArtistsInclude,
    cover: true,
    profile: {
      include: {
        user: false,
      },
    },
  },
};

export const assertDownloadable = (
  trackGroup: { publishedAt: Date | null; isPreorder: boolean },
  track?: { isPreview: boolean }
) => {
  if (!trackGroup.publishedAt || trackGroup.publishedAt > new Date()) {
    throw new AppError({
      httpCode: 403,
      description: trackGroup.publishedAt
        ? `This release isn't available for download until ${trackGroup.publishedAt.toISOString()}`
        : "This release isn't available for download yet",
    });
  }
  if (trackGroup.isPreorder && !track?.isPreview) {
    throw new AppError({
      httpCode: 403,
      description:
        "This pre-order isn't available for download until it's released",
    });
  }
};

export const findTrackPurchaseAndVoidToken = async (
  trackId: number,
  user: User
) => {
  let isCreator;
  try {
    isCreator = await doesTrackBelongToUser(Number(trackId), user);
  } catch (e) {}
  logger.info(`trackId: ${trackId} isCreator: ${isCreator}`);

  const purchase = await prisma.userTrackPurchase.findFirst({
    where: {
      trackId: Number(trackId),
      ...(!isCreator ? { userId: Number(user.id) } : {}),
    },
    include: {
      track: {
        include: {
          trackArtists: true,
          trackGroup: basicTrackGroupInclude,
        },
      },
    },
  });

  if (purchase) {
    if (!isCreator) {
      assertDownloadable(purchase.track.trackGroup, purchase.track);
    }
    // TODO: do we want a token to be reset after download?
    // If so we probably want to do this once the download is
    // complete on the client otherwise there might be errors
    // await setDownloadTokenToNull({
    //   userId: purchase.userId,
    //   trackGroupId: purchase.trackGroupId,
    // });
    return purchase;
  }

  const trackFromPurchasedRelease = await prisma.track.findFirst({
    where: {
      id: Number(trackId),
      trackGroup: {
        deletedAt: null,
        userTrackGroupPurchases: {
          some: { userId: Number(user.id) },
        },
      },
    },
    include: {
      trackArtists: true,
      trackGroup: basicTrackGroupInclude,
    },
  });

  if (trackFromPurchasedRelease) {
    if (!isCreator) {
      assertDownloadable(
        trackFromPurchasedRelease.trackGroup,
        trackFromPurchasedRelease
      );
    }
    return { track: trackFromPurchasedRelease };
  }

  throw new AppError({
    httpCode: 404,
    description: `trackId: ${trackId} no purchase found`,
  });
};

export const findPurchaseAndVoidToken = async (
  trackGroupId: number,
  user: User
) => {
  let isCreator;
  try {
    isCreator = await doesTrackGroupBelongToUser(Number(trackGroupId), user);
  } catch (e) {}
  logger.info(`trackGroupId: ${trackGroupId} isCreator: ${isCreator}`);

  // Look up the purchase without gating on publishedAt so we can distinguish
  // "no purchase exists" from "purchase exists but the album isn't released
  // yet" (e.g. preorders). #1773 was reported as "no purchase found" right
  // after a successful purchase — the misleading message hid the real cause.
  const purchase = await prisma.userTrackGroupPurchase.findFirst({
    where: {
      trackGroupId: Number(trackGroupId),
      ...(!isCreator ? { userId: Number(user.id) } : {}),
    },
    include: {
      trackGroup: basicTrackGroupInclude,
    },
  });

  if (!purchase) {
    throw new AppError({
      httpCode: 404,
      description: `trackGroupId: ${trackGroupId} no purchase found`,
    });
  }

  if (!isCreator) {
    assertDownloadable(purchase.trackGroup);
  }

  // TODO: do we want a token to be reset after download?
  // If so we probably want to do this once the download is
  // complete on the client otherwise there might be errors
  // await setDownloadTokenToNull({
  //   userId: purchase.userId,
  //   trackGroupId: purchase.trackGroupId,
  // });

  return purchase;
};

export const purchaseLinkNotFound = () =>
  new AppError({
    httpCode: 404,
    description: "Purchase doesn't exist for this link",
  });

export const findTrackPurchaseBasedOnTokenAndUpdate = async (
  trackId: number,
  token: string,
  userId?: number
) => {
  const purchase = await prisma.userTrackPurchase.findFirst({
    where: {
      userId: userId,
      singleDownloadToken: token,
      trackId: Number(trackId),
    },
    include: {
      track: {
        include: {
          trackArtists: true,
          trackGroup: basicTrackGroupInclude,
        },
      },
    },
  });

  if (!purchase) {
    throw purchaseLinkNotFound();
  }

  assertDownloadable(purchase.track.trackGroup, purchase.track);

  // TODO: do we want a token to be reset after download?
  // If so we probably want to do this once the download is
  // complete on the client otherwise there might be errors
  // await setDownloadTokenToNull({
  //   userId: user?.id,
  //   trackGroupId: Number(trackGroupId),
  // });

  return purchase.track;
};

export const trackGroupPublishedObject = () => ({
  publishedAt: { lte: new Date() },
  deletedAt: null,
  isHiddenTrackGroupForSongDrafts: false,
});

export const findPurchaseBasedOnTokenAndUpdate = async (
  trackGroupId: number,
  token: string,
  userId?: number
) => {
  const purchase = await prisma.userTrackGroupPurchase.findFirst({
    where: {
      userId: userId,
      singleDownloadToken: token,
      trackGroupId: Number(trackGroupId),
      trackGroup: { deletedAt: null },
    },
    include: {
      trackGroup: basicTrackGroupInclude,
    },
  });

  if (!purchase) {
    throw purchaseLinkNotFound();
  }

  assertDownloadable(purchase.trackGroup);

  // TODO: do we want a token to be reset after download?
  // If so we probably want to do this once the download is
  // complete on the client otherwise there might be errors
  // await setDownloadTokenToNull({
  //   userId: user?.id,
  //   trackGroupId: Number(trackGroupId),
  // });

  return purchase.trackGroup;
};

export const setDownloadTokenToNull = async ({
  userId,
  trackGroupId,
}: {
  userId: number;
  trackGroupId: number;
}) => {
  await prisma.userTrackGroupPurchase.updateMany({
    data: {
      singleDownloadToken: null,
    },
    where: {
      userId: userId,
      trackGroupId: trackGroupId,
    },
  });
};

export const processTrackGroupQueryOrder = (
  orderByString?: unknown
): Prisma.TrackGroupOrderByWithRelationInput[] => {
  let orderByObj: Partial<{
    releaseDate: "desc";
    id: "desc";
    createdAt: "desc";
  }> = {
    releaseDate: "desc",
  };
  if (orderByString === "random") {
  } else if (orderByString === "id") {
    orderByObj = {
      id: "desc",
    };
  } else if (orderByString === "createdAt") {
    orderByObj = {
      createdAt: "desc",
    };
  }
  // id breaks ties so skip/take pages never repeat or drop a release
  return orderByObj.id ? [orderByObj] : [orderByObj, { id: "desc" }];
};

export const createOrUpdatePledge = async ({
  userId,
  message,
  fundraiserId,
  amount,
  stripeSetupIntentId,
  stripeAccountId,
  currency,
}: {
  userId: number;
  fundraiserId: number;
  message?: string;
  amount: number;
  stripeSetupIntentId: string;
  stripeAccountId: string;
  currency?: string;
}) => {
  logger.info(
    `Creating or updating pledge for userId: ${userId}, fundraiserId: ${fundraiserId}`
  );
  const existing = await prisma.fundraiserPledge.findUnique({
    where: {
      userId_fundraiserId: { userId, fundraiserId: Number(fundraiserId) },
    },
  });
  if (
    existing?.paidAt ||
    (existing?.cancelledAt &&
      existing.stripeSetupIntentId === stripeSetupIntentId)
  ) {
    logger.info(
      `Not updating pledge ${existing.id}: it's already paid, or was cancelled after this setup intent`
    );
    return;
  }
  try {
    await prisma.fundraiserPledge.upsert({
      where: {
        userId_fundraiserId: {
          userId,
          fundraiserId: Number(fundraiserId),
        },
      },
      create: {
        user: {
          connect: {
            id: userId,
          },
        },
        fundraiser: {
          connect: {
            id: Number(fundraiserId),
          },
        },
        message,
        amount: Number(amount),
        stripeSetupIntentId: stripeSetupIntentId,
        stripeAccountId,
        currency,
      },
      update: {
        message: message,
        amount: Number(amount),
        stripeSetupIntentId: stripeSetupIntentId,
        stripeAccountId,
        currency,
        cancelledAt: null, // in case they are re-pledging after cancelling
      },
    });

    await sendBasecampAMessage(
      `New pledge amount: fundraiserId: <i>${fundraiserId}</i> pledged ${amount / 100} <b>${userId}</b>`
    );
  } catch (e) {
    throw new AppError({
      httpCode: 500,
      description: "Failed to create or update pledge.",
    });
  }
};
