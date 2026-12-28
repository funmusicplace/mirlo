import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";

import { Prisma } from "@mirlo/prisma/client";
import { Job } from "bullmq";
// @ts-ignore: Ignore import errors for github-slugger
import { slug } from "github-slugger";
import sinon from "sinon";

import prisma from "../prisma/prisma";
import { buildTokens, hashPassword } from "../src/routers/auth/utils";
import {
  trackGroupZipTarget,
  trackZipTarget,
} from "../src/utils/downloadCache";
import {
  CompletedPayment,
  EMPTY_PLATFORM_CURRENCY_VALUE,
} from "../src/utils/payments/completedPayment";
import { getSiteSettings } from "../src/utils/settings";
import { storageClient, uploadAudioHlsFile } from "../src/utils/storage";

const TRUNCATE_TABLES_SQL = `
  TRUNCATE TABLE
    "ActivityPubProfileFollowers",
    "ArtistLabel",
    "ArtistTourDate",
    "Checkout",
    "Client",
    "ContentFlag",
    "DataMigration",
    "DownloadableContent",
    "EmailVerification",
    "Font",
    "FontFile",
    "Fundraiser",
    "FundraiserImage",
    "FundraiserPledge",
    "Image",
    "InstanceLogo",
    "Invite",
    "License",
    "LocationTag",
    "Merch",
    "MerchDownloadableContent",
    "MerchImage",
    "MerchItemType",
    "MerchOption",
    "MerchOptionType",
    "MerchPurchase",
    "MerchShippingDestination",
    "Notification",
    "PaymentAccount",
    "OAuthPayload",
    "PendingImage",
    "Post",
    "PostImage",
    "PostSubscriptionTier",
    "PostTrack",
    "Profile",
    "ProfileLocationTag",
    "ProfileManager",
    "ProfileSubscriptionTier",
    "ProfileTipTier",
    "ProfileUserSubscription",
    "ProfileUserSubscriptionCharge",
    "ProfileUserSubscriptionConfirmation",
    "RecommendedTrackGroup",
    "Settings",
    "SubscriptionTierImage",
    "SubscriptionTierMerch",
    "SubscriptionTierRelease",
    "Tag",
    "Track",
    "TrackArtist",
    "TrackAudio",
    "TrackGroup",
    "TrackGroupDownload",
    "TrackGroupDownloadableContent",
    "TrackGroupDownloadCodes",
    "TrackGroupTag",
    "TrackPlay",
    "User",
    "UserProfileNotificationSetting",
    "UserProfileTip",
    "UserTrackGroupPurchase",
    "UserTrackPurchase",
    "UserTransaction",
    "UserTrustLevelChange",
    "UserWishlistItem",
    "YearGrid"
  CASCADE
`;

export const clearTables = async () => {
  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await prisma.$transaction([
        prisma.$executeRawUnsafe(`SET LOCAL lock_timeout = '2000'`),
        prisma.$executeRawUnsafe(TRUNCATE_TABLES_SQL),
      ]);
      return;
    } catch (e) {
      if (attempt === maxAttempts) {
        throw e;
      }
      await new Promise((resolve) => setTimeout(resolve, 300 * attempt));
    }
  }
};

export const createClient = async (clientKey: string) => {
  const client = await prisma.client.create({
    data: {
      key: clientKey,
      applicationName: "Test Client",
      applicationUrl: "http://localhost",
      allowedCorsOrigins: ["http://localhost/callback"],
    },
  });
  return client;
};

export const createUser = async ({
  stripeAccountId,
  canReceivePayments,
  ...data
}: Prisma.UserCreateArgs["data"] & {
  stripeAccountId?: string | null;
  canReceivePayments?: boolean;
}) => {
  const createData: Prisma.UserCreateArgs["data"] = {
    ...data,
    password: data.password ? await hashPassword(data.password) : undefined,
  };

  const user = await prisma.user.create({
    data: createData,
  });

  if (stripeAccountId) {
    await prisma.paymentAccount.create({
      data: {
        userId: user.id,
        processor: "STRIPE",
        accountId: stripeAccountId,
        canReceivePayments: canReceivePayments ?? false,
      },
    });
  }

  const { accessToken } = buildTokens(
    user,
    user.isAdmin ? Date.now() : undefined
  );

  return {
    user,
    accessToken,
  };
};

export const createProfile = async (
  userId: number,
  data?: Partial<Prisma.ProfileCreateArgs["data"]>
) => {
  const profile = await prisma.profile.create({
    data: {
      name: data?.name ?? "Test artist",
      urlSlug:
        data?.urlSlug ||
        (data?.name ? slug(data?.name) : `test-artist-${randomUUID()}`),
      userId,
      enabled: data?.enabled ?? true,
      subscriptionTiers: data?.subscriptionTiers,
      linksJson: data?.linksJson,
      activityPub: data?.activityPub ?? false,
      apIdentifier: data?.apIdentifier,
      type: data?.type ?? "ARTIST",
      paymentToUserId: data?.paymentToUserId,
      allowDirectMessages: data?.allowDirectMessages ?? false,
      allowFediverseMentions: data?.allowFediverseMentions ?? true,
      federatedStreaming: data?.federatedStreaming ?? false,
      federatedStreamingOptInDate: data?.federatedStreamingOptInDate ?? null,
      federatedStreamingOptOutDate: data?.federatedStreamingOptOutDate ?? null,
      defaultPlatformFee: data?.defaultPlatformFee,
      purchaseEntireCatalogMinPrice: data?.purchaseEntireCatalogMinPrice,
      purchaseEntireCatalogPercentage: data?.purchaseEntireCatalogPercentage,
      purchaseEntireCatalogEnabled: data?.purchaseEntireCatalogEnabled ?? true,
    },
    include: {
      subscriptionTiers: true,
    },
  });
  return profile;
};

export const createProfileImage = async (
  profileId: number,
  field: "avatar" | "background",
  data?: { url?: string[]; keyPrefix?: string }
) =>
  prisma.image.create({
    data: {
      ...data,
      dimensions: field,
      profileId,
      ...(field === "avatar"
        ? { avatarOf: { connect: { id: profileId } } }
        : { backgroundOf: { connect: { id: profileId } } }),
    },
  });

export const createArtistLabel = async (data: {
  artistId: number;
  labelUserId: number;
  isLabelApproved?: boolean;
  isArtistApproved?: boolean;
  canLabelManageArtist?: boolean;
  canLabelAddReleases?: boolean;
  isDisplayedOnArtistPage?: boolean;
}) => {
  return prisma.artistLabel.create({
    data: {
      artistId: data.artistId,
      labelUserId: data.labelUserId,
      isLabelApproved: data.isLabelApproved ?? true,
      isArtistApproved: data.isArtistApproved ?? true,
      canLabelManageArtist: data.canLabelManageArtist ?? false,
      canLabelAddReleases: data.canLabelAddReleases ?? true,
      isDisplayedOnArtistPage: data.isDisplayedOnArtistPage ?? false,
    },
  });
};

export const createPost = async (
  profileId: number,
  data?: Partial<Prisma.PostCreateArgs["data"]>
) => {
  const post = await prisma.post.create({
    data: {
      title: data?.title ?? "Test title",
      profileId,
      isPublic: data?.isPublic ?? true,
      urlSlug: data?.urlSlug || (data?.title ? slug(data?.title) : "test-post"),
      content: data?.content ?? "The content",
      shouldSendEmail: data?.shouldSendEmail,
      isDraft: data?.isDraft ?? true,
      publishedAt: data?.publishedAt ?? new Date(),
      hasActivityPubBeenSent: data?.hasActivityPubBeenSent ?? false,
    },
  });
  return post;
};

export const createPostImage = async (
  post: { id: number; profileId: number | null },
  data?: { extension?: string; keyPrefix?: string }
) => {
  const id = randomUUID();
  return prisma.image.create({
    data: {
      id,
      url: [`${id}.${data?.extension ?? "jpg"}`],
      keyPrefix: data?.keyPrefix,
      dimensions: "artwork",
      profileId: post.profileId,
      postImage: { create: { postId: post.id } },
    },
  });
};

export const createTier = async (
  profileId: number,
  data?: Partial<Prisma.ProfileSubscriptionTierCreateArgs["data"]>
) => {
  const tier = await prisma.profileSubscriptionTier.create({
    data: {
      minAmount: data?.minAmount,
      defaultAmount: data?.defaultAmount,
      allowVariable: data?.allowVariable,
      name: data?.name ?? "Test title",
      profileId,
      isDefaultTier: data?.isDefaultTier,
      collectAddress: data?.collectAddress,
      platformPercent: data?.platformPercent,
      interval: data?.interval,
      urlSlug: data?.urlSlug,
      hiddenAt: data?.hiddenAt,
    },
  });
  return tier;
};

export const createTrackGroup = async (
  profileId: number,
  data?: {
    tracks?: {
      title: string;
      isPreview?: boolean;
      order?: number;
      lyrics?: string;
      description?: string;
      audio?: { create: { uploadState?: "SUCCESS" } };
    }[];
  } & Partial<Prisma.TrackGroupCreateArgs["data"]>
) => {
  const tg = await prisma.trackGroup.create({
    data: {
      minPrice: data?.minPrice,
      suggestedPrice: data?.suggestedPrice,
      title: data?.title ?? "Test trackGroup",
      about: data?.about,
      credits: data?.credits,
      coverCredit: data?.coverCredit,
      urlSlug:
        data?.urlSlug || (data?.title ? slug(data?.title) : "test-trackgroup"),
      profile: { connect: { id: profileId } },
      publishedAt:
        data?.publishedAt === null ? null : (data?.publishedAt ?? new Date()),
      isGettable: data?.isGettable ?? true,
      stripeProductKey: data?.stripeProductKey ?? null,
      ...(data?.paymentToUserId && {
        paymentToUser: { connect: { id: data.paymentToUserId } },
      }),
      releaseDate:
        data?.releaseDate === null ? null : (data?.releaseDate ?? new Date()),
      isPreorder: data?.isPreorder ?? false,
      hideFromSearch: data?.hideFromSearch ?? false,
      platformPercent: data?.platformPercent,
      ...(data?.isPublic !== undefined && { isPublic: data.isPublic }),
      ...(data?.adminEnabled !== undefined && {
        adminEnabled: data.adminEnabled,
      }),
      ...(data?.isHiddenTrackGroupForSongDrafts !== undefined && {
        isHiddenTrackGroupForSongDrafts: data.isHiddenTrackGroupForSongDrafts,
      }),
      cover:
        data?.cover !== undefined
          ? data.cover
          : {
              create: {
                url: ["test-url"],
                dimensions: "artwork",
                profileId,
              },
            },
      tracks: {
        create: data?.tracks ?? [
          {
            title: "test track",
            audio: {
              create: {
                uploadState: "SUCCESS",
              },
            },
          },
        ],
      },
    },
  });
  return tg;
};

export const createRecommendedTrackGroup = async (
  trackGroupId: number,
  recommendedTrackGroupId: number
) => {
  return prisma.recommendedTrackGroup.create({
    data: { trackGroupId, recommendedTrackGroupId },
  });
};

export const createMerch = async (
  profileId: number,
  data?: Partial<Prisma.MerchCreateArgs["data"]>
) => {
  const merch = await prisma.merch.create({
    data: {
      minPrice: data?.minPrice ?? 0,
      description: data?.description ?? "Test description",
      quantityRemaining: data?.quantityRemaining ?? 0,
      includePurchaseTrackGroupId: data?.includePurchaseTrackGroupId,
      isPublic: data?.isPublic ?? false,
      title: data?.title ?? "Test trackGroup",
      profileId,
      urlSlug: slug(data?.title ?? "test-merch"),
      platformPercent: data?.platformPercent,
    },
  });

  return merch;
};

export const createMerchShippingDestination = async (data: {
  merchId: string;
  homeCountry?: string;
  destinationCountry?: string | null;
  costUnit?: number;
  costExtraUnit?: number;
}) => {
  return prisma.merchShippingDestination.create({
    data: {
      merchId: data.merchId,
      homeCountry: data.homeCountry ?? "us",
      destinationCountry: data.destinationCountry ?? null,
      costUnit: data.costUnit ?? 0,
      costExtraUnit: data.costExtraUnit ?? 0,
    },
  });
};

export const createTrack = async (
  trackGroupId: number,
  data?: Partial<Prisma.TrackCreateArgs["data"]>
) => {
  const track = await prisma.track.create({
    data: {
      title: data?.title,
      trackGroupId,
      description: data?.description,
      stripeProductKey: data?.stripeProductKey,
      minPrice: data?.minPrice,
      isPreview: data?.isPreview,
      allowIndividualSale: data?.allowIndividualSale,
      order: data?.order,
    },
  });

  await prisma.trackAudio.create({
    data: {
      trackId: track.id,
      uploadState: "SUCCESS",
    },
  });
  return track;
};

export const createUserTrackGroupPurchase = async (
  userId: number,
  trackGroupId: number,
  data?: { amount?: number; currency?: string; createdAt?: Date }
) => {
  const transaction = await prisma.userTransaction.create({
    data: {
      userId,
      amount: data?.amount ?? 1000,
      currency: data?.currency ?? "usd",
      createdAt: data?.createdAt,
      paymentStatus: "COMPLETED",
    },
  });

  const purchase = await prisma.userTrackGroupPurchase.create({
    data: {
      userId,
      trackGroupId,
      userTransactionId: transaction.id,
      createdAt: data?.createdAt,
    },
  });

  return purchase;
};

export const createUserTrackPurchase = async (
  userId: number,
  trackId: number,
  data?: { amount?: number; currency?: string; createdAt?: Date }
) => {
  const transaction = await prisma.userTransaction.create({
    data: {
      userId,
      amount: data?.amount ?? 1000,
      currency: data?.currency ?? "usd",
      createdAt: data?.createdAt,
    },
  });
  const purchase = await prisma.userTrackPurchase.create({
    data: {
      userId,
      trackId,
      transactionId: transaction.id,
      datePurchased: data?.createdAt,
    },
  });
  return purchase;
};

export const createTrackPlay = async (
  trackId: number,
  data?: { userId?: number; createdAt?: Date }
) => {
  const trackPlay = await prisma.trackPlay.create({
    data: {
      trackId,
      userId: data?.userId,
      createdAt: data?.createdAt,
    },
  });
  return trackPlay;
};

export const createFundraiser = async (
  profileId: number,
  {
    trackGroupId,
    ...data
  }: Partial<Prisma.FundraiserUncheckedCreateInput> & {
    trackGroupId?: number;
  } = {}
) => {
  const fundraiser = await prisma.fundraiser.create({
    data: {
      name: "Test Fundraiser",
      goalAmount: 50000,
      ...data,
      profileId,
      ...(trackGroupId && {
        trackGroups: { connect: { id: trackGroupId } },
      }),
    },
  });
  return fundraiser;
};

export const createFundraiserPledge = async (
  fundraiserId: number,
  userId: number,
  data?: Partial<Prisma.FundraiserPledgeUncheckedCreateInput>
) => {
  const pledge = await prisma.fundraiserPledge.create({
    data: {
      amount: 5000,
      stripeSetupIntentId: `seti_test_${Math.random()}`,
      ...data,
      fundraiserId,
      userId,
    },
  });
  return pledge;
};

export const createSiteSettings = async (data?: Record<string, any>) => {
  const settings = await prisma.settings.upsert({
    where: { id: 1 },
    update: {
      settings: data || ({} as any),
    },
    create: {
      settings: data || ({} as any),
    },
  });
  return settings;
};

export const completeInstanceSetup = async () => {
  await getSiteSettings();
  await prisma.settings.updateMany({
    data: { setupCompletedAt: new Date() },
  });
};

export const getUserByEmail = async (email: string) => {
  return prisma.user.findFirst({
    where: { email },
  });
};

export const createSubscription = async (
  userId: number,
  tierId: number,
  amount: number = 500,
  data?: Partial<Prisma.ProfileUserSubscriptionUncheckedCreateInput>
) => {
  return prisma.profileUserSubscription.create({
    data: {
      userId,
      profileSubscriptionTierId: tierId,
      amount,
      ...data,
    },
  });
};

export const createCheckout = (
  profileId: number,
  resolvedItems?: Prisma.InputJsonArray,
  intent?: { stripeId: string; stripeAccountId: string }
) =>
  prisma.checkout.create({
    data: { profileId, items: [], resolvedItems, ...intent },
  });

export const createContentFlag = async (
  data: Partial<Prisma.ContentFlagUncheckedCreateInput> = {}
) => {
  return prisma.contentFlag.create({
    data: {
      source: "USER_REPORT",
      ...data,
    },
  });
};

export const createNotification = async (data: {
  userId: number;
  notificationType: string;
  trackGroupId?: number;
  relatedUserId?: number;
  profileId?: number;
  content?: string;
  metadata?: Prisma.InputJsonValue;
  /** Accepted while the artist->profile rename lands across the test suite. */
  artistId?: number;
}) => {
  const { profileId, artistId, ...rest } = data;
  return prisma.notification.create({
    data: {
      ...rest,
      profileId: profileId ?? artistId,
    } as Prisma.NotificationCreateArgs["data"],
  });
};

export const createSilentWavBuffer = (durationSeconds = 0.5) => {
  const sampleRate = 8000;
  const channels = 1;
  const bitsPerSample = 16;
  const blockAlign = (channels * bitsPerSample) / 8;
  const byteRate = sampleRate * blockAlign;
  const sampleCount = Math.floor(sampleRate * durationSeconds);
  const dataSize = sampleCount * blockAlign;

  const wav = Buffer.alloc(44 + dataSize);

  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + dataSize, 4);
  wav.write("WAVE", 8);
  wav.write("fmt ", 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); // PCM
  wav.writeUInt16LE(channels, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(byteRate, 28);
  wav.writeUInt16LE(blockAlign, 32);
  wav.writeUInt16LE(bitsPerSample, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(dataSize, 40);

  return wav;
};

export const fakePayment = (
  overrides: Partial<CompletedPayment> = {}
): CompletedPayment => ({
  id: "pi_test",
  amount: 0,
  currency: "usd",
  metadata: {},
  platformCut: 0,
  processorFee: 0,
  platformCurrencyValue: EMPTY_PLATFORM_CURRENCY_VALUE,
  shippingAddress: null,
  ...overrides,
});

export const mockJob = (data: object): Job =>
  ({ data, updateProgress: async () => {} }) as unknown as Job;

export const currentZipTarget = async (
  type: "track" | "trackGroup",
  id: number
) => {
  if (type === "trackGroup") {
    return trackGroupZipTarget(
      await prisma.trackGroup.findFirstOrThrow({
        where: { id },
        select: { id: true, downloadVersion: true },
      })
    );
  }
  const track = await prisma.track.findFirstOrThrow({
    where: { id },
    select: {
      id: true,
      trackGroupId: true,
      trackGroup: { select: { downloadVersion: true } },
    },
  });
  return trackZipTarget(track, track.trackGroup);
};

export const seedTrackAudio = async (trackId: number, extension = "wav") => {
  const audio = await prisma.trackAudio.findFirstOrThrow({
    where: { trackId },
  });
  const updated = await prisma.trackAudio.update({
    where: { id: audio.id },
    data: { fileExtension: extension },
  });
  await uploadAudioHlsFile(
    audio.id,
    `original.${extension}`,
    Readable.from(createSilentWavBuffer())
  );
  return updated;
};

/**
 * Artist-named alias kept so specs can migrate to the profile naming a domain
 * at a time. Removed once nothing calls it.
 */
export const createArtist = createProfile;

export default {
  createProfile,
  createArtist,
  createArtistLabel,
  createPost,
  createTier,
  createTrackGroup,
  createRecommendedTrackGroup,
  createTrack,
  createUser,
  createUserTrackGroupPurchase,
  createUserTrackPurchase,
  createTrackPlay,
  createFundraiser,
  createFundraiserPledge,
  clearTables,
  createClient,
  getUserByEmail,
  createSubscription,
  createNotification,
  createMerch,
  createMerchShippingDestination,
};

type StorageInput = { Bucket?: string; Key?: string; Prefix?: string };

export const stubStorage = (
  options: {
    body?: Buffer;
    head?: Record<string, unknown> | Error;
    listKeys?: string[];
  } = {}
) => {
  const stub = sinon
    .stub(storageClient!, "send")
    .callsFake(async (command: any) => {
      switch (command.constructor.name) {
        case "HeadObjectCommand":
          if (options.head instanceof Error) throw options.head;
          return options.head ?? {};
        case "GetObjectCommand": {
          const body = options.body ?? Buffer.alloc(0);
          return {
            Body: Object.assign(Readable.from([body]), {
              transformToByteArray: async () => new Uint8Array(body),
            }),
          };
        }
        case "ListObjectsV2Command":
          return { Contents: (options.listKeys ?? []).map((Key) => ({ Key })) };
        default:
          return {};
      }
    });
  const inputs = (commandName: string): StorageInput[] =>
    stub
      .getCalls()
      .map((call) => call.args[0] as any)
      .filter((command) => command.constructor.name === commandName)
      .map((command) => command.input);
  const first = (commandName: string) => {
    const input = inputs(commandName)[0];
    return [input?.Bucket, input?.Key ?? input?.Prefix];
  };
  return { stub, inputs, first, options };
};

export const stripeCanReceivePayments = async (userId: number) =>
  (
    await prisma.paymentAccount.findUnique({
      where: { userId_processor: { userId, processor: "STRIPE" } },
    })
  )?.canReceivePayments ?? false;
