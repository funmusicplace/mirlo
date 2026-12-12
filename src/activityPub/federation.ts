import crypto from "crypto";

import { createFederation } from "@fedify/fedify";
import {
  exportJwk,
  generateCryptoKeyPair,
  importJwk,
} from "@fedify/fedify/sig";
import {
  Accept,
  Article,
  CryptographicKey,
  Create,
  Delete,
  Follow,
  Image,
  isActor,
  Mention,
  Note,
  Page,
  Person,
  PUBLIC_COLLECTION,
  Question,
  Undo,
  Audio,
} from "@fedify/fedify/vocab";
import { RedisKvStore, RedisMessageQueue } from "@fedify/redis";
import prisma from "@mirlo/prisma";
import { Prisma } from "@mirlo/prisma/client";

import {
  apIdentifierForProfile,
  buildPostCreateActivity,
  buildReleaseAudio,
  buildReleaseCreateActivity,
  decodePathSafely,
  getPostUrl,
  getTemporal,
  NODEINFO_PATH,
  parseMentionsFromContent,
  remoteHtmlToText,
  root,
  toBoundedText,
} from "../activityPub/utils";
import { redisClient } from "../config/redis";
import logger from "../logger";
import {
  getFeedCountForProfile,
  getFeedPageForProfile,
} from "../routers/v1/artists/{id}/feed";
import { whereForVisibleProfile } from "../utils/artist";
import { getClient } from "../utils/getClient";
import { storedImageUrl } from "../utils/images";
import { escapeLikePattern } from "../utils/likePattern";
import { postImagesForContent, resolvePostContent } from "../utils/postContent";
import { getSiteSettings } from "../utils/settings";
import {
  trackGroupPublishedObject,
  whereForVisibleTrackGroup,
} from "../utils/trackGroup";
import { isPost, isTrackGroup } from "../utils/typeguards";

const PROFILE_AP_IDENTIFIER = /^profiles\/([1-9]\d{0,8})$/;

type ProfileTextMatch = string | { equals: string; mode: "insensitive" };

const findApProfileExactThenInsensitive = async (
  whereFor: (match: ProfileTextMatch) => Prisma.ProfileWhereInput,
  value: string
) => {
  const select = { id: true, apIdentifier: true };
  const exactMatch = await prisma.profile.findFirst({
    where: { ...whereFor(value), deletedAt: null },
    select,
  });
  if (exactMatch) {
    return exactMatch;
  }
  return prisma.profile.findFirst({
    where: {
      ...whereFor({ equals: escapeLikePattern(value), mode: "insensitive" }),
      deletedAt: null,
    },
    select,
    orderBy: { id: "asc" },
  });
};

export const findApProfile = async (identifier: string) => {
  const decoded = decodePathSafely(identifier);
  const profileId = PROFILE_AP_IDENTIFIER.exec(decoded)?.[1];
  let profile;
  if (profileId) {
    profile = await prisma.profile.findFirst({
      where: { id: Number(profileId), apIdentifier: null, deletedAt: null },
      select: { id: true, apIdentifier: true },
    });
  } else {
    profile = await findApProfileExactThenInsensitive(
      (match) => ({ apIdentifier: match }),
      decoded
    );
  }
  if (!profile) {
    return undefined;
  }
  return { id: profile.id, identifier: apIdentifierForProfile(profile) };
};

export async function ensureProfileHasApKeys(profileId: number) {
  const artist = await prisma.profile.findFirst({ where: { id: profileId } });
  if (!artist) throw new Error(`Profile not found: ${profileId}`);

  if (!artist.apPublicKey || !artist.apPrivateKey) {
    const { publicKey, privateKey } =
      await generateCryptoKeyPair("RSASSA-PKCS1-v1_5");
    const publicJwk = JSON.stringify(await exportJwk(publicKey));
    const privateJwk = JSON.stringify(await exportJwk(privateKey));

    await prisma.profile.update({
      where: { id: artist.id },
      data: { apPublicKey: publicJwk, apPrivateKey: privateJwk },
    });

    return { ...artist, apPublicKey: publicJwk, apPrivateKey: privateJwk };
  }

  return artist;
}

export const kvStore = new RedisKvStore(redisClient);
export const messageQueue = new RedisMessageQueue(() =>
  redisClient.duplicate()
);

export const federation = createFederation<void>({
  kv: kvStore,
  queue: messageQueue,
  skipSignatureVerification: process.env.NODE_ENV === "test",
  allowPrivateAddress: process.env.NODE_ENV === "test",
});

export const createApContext = () =>
  federation.createContext(new Request(`https://${root}`), undefined);

federation
  .setActorDispatcher("/v1/ap/{+identifier}", async (ctx, requested) => {
    const apProfile = await findApProfile(requested);
    if (!apProfile) return null;
    const { identifier } = apProfile;

    const artist = await prisma.profile.findFirst({
      where: { id: apProfile.id, enabled: true, activityPub: true },
      include: { avatar: true, background: true },
    });

    if (!artist) return null;

    const client = await getClient();
    const artistWithKeys = await ensureProfileHasApKeys(artist.id);
    let publicKeyObj: CryptographicKey | undefined;
    if (artistWithKeys.apPublicKey) {
      const pubKey = await importJwk(
        JSON.parse(artistWithKeys.apPublicKey),
        "public"
      );
      const actorUri = ctx.getActorUri(identifier);
      publicKeyObj = new CryptographicKey({
        id: new URL(`${actorUri.href}#main-key`),
        owner: actorUri,
        publicKey: pubKey,
      });
    }

    return new Person({
      id: ctx.getActorUri(identifier),
      preferredUsername: artist.urlSlug,
      name: artist.name,
      summary: artist.bio ?? undefined,
      discoverable: true,
      inbox: ctx.getInboxUri(identifier),
      outbox: ctx.getOutboxUri(identifier),
      followers: ctx.getFollowersUri(identifier),
      url: new URL(`${client.applicationUrl}/${artist.urlSlug}`),
      publicKey: publicKeyObj,
      icon: artist.avatar
        ? new Image({
            mediaType: "image/webp",
            url: new URL(storedImageUrl(artist.avatar, artist.avatar.url[0])),
          })
        : undefined,
      image: artist.background
        ? new Image({
            mediaType: "image/webp",
            url: new URL(
              storedImageUrl(artist.background, artist.background.url[0])
            ),
          })
        : undefined,
    });
  })
  .mapHandle(async (_ctx, username) => {
    const profile = await findApProfileExactThenInsensitive(
      (match) => ({ urlSlug: match }),
      username
    );
    return profile ? apIdentifierForProfile(profile) : null;
  })
  .setKeyPairsDispatcher(async (_ctx, identifier) => {
    const parsedId = (await findApProfile(identifier))?.id;
    if (!parsedId) return [];

    let artist;
    try {
      artist = await ensureProfileHasApKeys(parsedId);
    } catch (e) {
      logger.warn(`ensureProfileHasApKeys failed for ${identifier}: ${e}`);
      return [];
    }

    if (!artist.apPublicKey || !artist.apPrivateKey) return [];

    const publicKey = await importJwk(JSON.parse(artist.apPublicKey), "public");
    const privateKey = await importJwk(
      JSON.parse(artist.apPrivateKey),
      "private"
    );

    return [{ publicKey, privateKey }];
  });

const OUTBOX_PAGE_SIZE = 20;

federation
  .setOutboxDispatcher(
    "/v1/ap/{identifier}/outbox",
    async (ctx, identifier, cursor) => {
      const parsedId = (await findApProfile(identifier))?.id;
      if (!parsedId) return null;

      const artist = await prisma.profile.findFirst({
        where: { id: parsedId, activityPub: true },
        include: {
          subscriptionTiers: true,
        },
      });
      if (!artist) return null;
      const skip = Math.max(parseInt(cursor ?? "", 10) || 0, 0);
      const { results: page, hasMore } = await getFeedPageForProfile(
        undefined,
        artist,
        OUTBOX_PAGE_SIZE,
        skip
      );
      const nextCursor = hasMore ? String(skip + OUTBOX_PAGE_SIZE) : null;
      const prevCursor =
        skip > 0 ? String(Math.max(0, skip - OUTBOX_PAGE_SIZE)) : null;

      const client = await getClient();
      const creates = page.map((item) => {
        if (isPost(item)) {
          return buildPostCreateActivity(
            ctx,
            artist,
            { ...item, images: [] },
            client.applicationUrl,
            parseMentionsFromContent(item.content ?? "")
          );
        } else if (isTrackGroup(item)) {
          return buildReleaseCreateActivity(
            ctx,
            artist,
            { ...item, tags: (item as { tags?: string[] }).tags ?? [] },
            client.applicationUrl
          );
        } else {
          throw new Error(`Unknown item type in feed: ${item}`);
        }
      });
      return {
        items: creates,
        nextCursor,
        prevCursor,
      };
    }
  )
  .setFirstCursor(async () => "0")
  .setCounter(async (_ctx, identifier) => {
    const parsedId = (await findApProfile(identifier))?.id;
    if (!parsedId) return 0n;
    const artist = await prisma.profile.findFirst({
      where: { id: parsedId, activityPub: true },
    });
    if (!artist) return 0n;
    return BigInt(await getFeedCountForProfile(artist));
  });

const findAPReleaseById = async (id: number) => {
  return await prisma.trackGroup.findFirst({
    where: {
      id,
      ...trackGroupPublishedObject(),
      adminEnabled: true,
      profile: {
        enabled: true,
        activityPub: true,
      },
    },
    include: {
      profile: true,
      cover: true,
      tags: { include: { tag: true } },
    },
  });
};

export const sendReleaseToActivityPubFollowers = async (
  trackGroupId: number
) => {
  const trackGroup = await findAPReleaseById(trackGroupId);
  if (!trackGroup) return;

  const identifier = apIdentifierForProfile(trackGroup.profile);
  const ctx = createApContext();
  const client = await getClient();
  await ctx.sendActivity(
    { identifier },
    "followers",
    buildReleaseCreateActivity(
      ctx,
      trackGroup.profile,
      { ...trackGroup, tags: trackGroup.tags.map((t) => t.tag.tag) },
      client.applicationUrl
    )
  );
};

const findAPPostById = async (id: number) => {
  return await prisma.post.findFirst({
    where: {
      id,
      deletedAt: null,
      isDraft: false,
      isPublic: true,
      publishedAt: { lte: new Date() },
      profile: {
        enabled: true,
        activityPub: true,
      },
    },
    include: {
      profile: true,
      images: postImagesForContent,
    },
  });
};

const MENTION_LOOKUP_TIMEOUT_MS = 5000;
const AP_MENTION_EXCERPT_LENGTH = 500;
const MAX_ACTOR_NAME_LENGTH = 200;
const MAX_INSPECTED_TAGS = 50;
const AP_MENTION_DEDUP_TTL_SECONDS = 24 * 60 * 60;
const AP_MENTION_DEDUP_PREFIX = "ap-mention";
const AP_MENTION_TOMBSTONE_PREFIX = "ap-mention-deleted";
const MAX_AP_URL_LENGTH = 2048;
const AP_USERNAME_REGEX = /^[\p{L}\p{M}\p{N}_.-]{1,64}$/u;
const MENTIONABLE_OBJECT_TYPES = [Note, Article, Page, Question];

const mentionTombstoneKey = (actor: string, objectId?: string) =>
  objectId
    ? `${AP_MENTION_TOMBSTONE_PREFIX}:${actor}:${objectId}`
    : `${AP_MENTION_TOMBSTONE_PREFIX}:${actor}`;

const markMentionsDeleted = (actor: string, objectId?: string) =>
  redisClient.set(
    mentionTombstoneKey(actor, objectId),
    "1",
    "EX",
    AP_MENTION_DEDUP_TTL_SECONDS
  );

const discardIfDeletedMeanwhile = async (
  notificationId: string,
  actor: string,
  objectId: string
) => {
  const deleted = await redisClient.exists(
    mentionTombstoneKey(actor, objectId),
    mentionTombstoneKey(actor)
  );
  if (deleted > 0) {
    await prisma.notification.deleteMany({ where: { id: notificationId } });
  }
  return deleted > 0;
};

export const sendPostToActivityPubFollowers = async (postId: number) => {
  const post = await findAPPostById(postId);
  if (!post?.profile) return false;

  const identifier = apIdentifierForProfile(post.profile);
  const ctx = createApContext();
  const client = await getClient();
  const mentions = parseMentionsFromContent(post.content ?? "");
  const activity = buildPostCreateActivity(
    ctx,
    post.profile,
    post,
    client.applicationUrl,
    mentions
  );

  await ctx.sendActivity({ identifier }, "followers", activity);

  // The followers fanout skips followers without a known inbox.
  const followersWithInbox = await prisma.activityPubProfileFollowers.findMany({
    where: { profileId: post.profile.id, inboxUrl: { not: null } },
    select: { actor: true },
  });
  const coveredActors = followersWithInbox.map((f) => f.actor);
  const mentionsToDeliver = mentions.filter(
    (m) =>
      !m.href.startsWith(`https://${root}/`) && !coveredActors.includes(m.href)
  );

  for (const mention of mentionsToDeliver) {
    try {
      const actor = await ctx.lookupObject(mention.href, {
        signal: AbortSignal.timeout(MENTION_LOOKUP_TIMEOUT_MS),
      });
      if (!isActor(actor) || !actor.inboxId) {
        throw new Error(`No inbox found for mentioned actor ${mention.href}`);
      }
      await ctx.sendActivity({ identifier }, actor, activity);
    } catch (error) {
      logger.error(
        `sendPostToActivityPubFollowers: failed to send mention of post ${post.id} to ${mention.href}:`,
        error
      );
    }
  }

  return true;
};

federation.setObjectDispatcher(
  Article,
  "/v1/ap/{+identifier}/posts/{postId}",
  async (ctx, values) => {
    const apProfile = await findApProfile(values.identifier);
    if (!apProfile) return null;
    const { identifier } = apProfile;

    const post = await findAPPostById(Number(values.postId));
    if (!post?.profile || post.profileId !== apProfile.id) return null;

    const client = await getClient();
    return new Article({
      id: ctx.getObjectUri(Article, { identifier, postId: String(post.id) }),
      attribution: ctx.getActorUri(identifier),
      to: PUBLIC_COLLECTION,
      name: post.title,
      content: resolvePostContent(post) ?? undefined,
      published: getTemporal(post.publishedAt),
      url: getPostUrl(client.applicationUrl, post.profile.urlSlug, post),
    });
  }
);

federation.setObjectDispatcher(
  Audio,
  "/v1/ap/{+identifier}/releases/{releaseId}",
  async (ctx, { identifier, releaseId }) => {
    const parsedId = (await findApProfile(identifier))?.id;
    if (!parsedId) return null;

    const trackGroup = await findAPReleaseById(Number(releaseId));
    if (!trackGroup || trackGroup.profileId !== parsedId) return null;

    const client = await getClient();

    return buildReleaseAudio(
      ctx,
      trackGroup.profile,
      { ...trackGroup, tags: trackGroup.tags.map((t) => t.tag.tag) },
      client.applicationUrl
    );
  }
);

federation.setObjectDispatcher(
  Create,
  "/v1/ap/{+identifier}/activities/{activityId}",
  async (ctx, values) => {
    const apProfile = await findApProfile(values.identifier);
    if (!apProfile) return null;
    const { identifier } = apProfile;
    const parsedId = apProfile.id;

    const artist = await prisma.profile.findFirst({
      where: { id: parsedId, activityPub: true },
    });
    if (!artist) return null;

    const dashIndex = values.activityId.indexOf("-");
    if (dashIndex === -1) return null;
    const type = values.activityId.slice(0, dashIndex);
    const rawId = Number(values.activityId.slice(dashIndex + 1));
    if (isNaN(rawId)) return null;
    const activityId = `${type}-${rawId}`;

    if (type === "post") {
      const post = await findAPPostById(Number(rawId));
      if (!post || post.profileId !== parsedId) return null;

      return new Create({
        id: ctx.getObjectUri(Create, { identifier, activityId }),
        actor: ctx.getActorUri(identifier),
        object: ctx.getObjectUri(Article, {
          identifier,
          postId: String(rawId),
        }),
        published: getTemporal(post.publishedAt),
      });
    } else if (type === "release") {
      const trackGroup = await findAPReleaseById(Number(rawId));
      if (!trackGroup || trackGroup.profileId !== parsedId) return null;

      return new Create({
        id: ctx.getObjectUri(Create, { identifier, activityId }),
        actor: ctx.getActorUri(identifier),
        object: ctx.getObjectUri(Audio, {
          identifier,
          releaseId: String(rawId),
        }),
        published: getTemporal(trackGroup.releaseDate),
      });
    }

    return null;
  }
);

federation
  .setFollowersDispatcher(
    "/v1/ap/{+identifier}/followers",
    async (_ctx, identifier) => {
      const parsedId = (await findApProfile(identifier))?.id;
      if (!parsedId) return null;

      const artist = await prisma.profile.findFirst({
        where: { id: parsedId, activityPub: true },
      });
      if (!artist) return null;

      const followers = await prisma.activityPubProfileFollowers.findMany({
        where: { profileId: parsedId },
      });

      return {
        items: followers
          .filter((f) => f.inboxUrl !== null)
          .map((f) => ({
            id: new URL(f.actor),
            inboxId: new URL(f.inboxUrl!),
          })),
      };
    }
  )
  .setCounter(async (_ctx, identifier) => {
    const parsedId = (await findApProfile(identifier))?.id;
    if (!parsedId) return 0n;
    const artist = await prisma.profile.findFirst({
      where: { id: parsedId, activityPub: true },
    });
    if (!artist) return 0n;
    const count = await prisma.activityPubProfileFollowers.count({
      where: { profileId: parsedId },
    });
    return BigInt(count);
  });

federation
  .setInboxListeners("/v1/ap/{+identifier}/inbox")
  .on(Follow, async (ctx, follow) => {
    if (!ctx.recipient || !follow.actorId) return;

    const apProfile = await findApProfile(ctx.recipient);
    if (!apProfile) return;
    const { identifier } = apProfile;

    const artist = await prisma.profile.findFirst({
      where: { id: apProfile.id },
    });
    if (!artist) return;

    const actorHref = follow.actorId.href;

    const followerActor = await follow.getActor(ctx);
    if (!followerActor?.inboxId) {
      throw new Error(`No inbox found for follower ${actorHref}`);
    }
    const inboxUrl = followerActor.inboxId.href;
    const followerKey = {
      actor_profileId: { profileId: artist.id, actor: actorHref },
    };

    const existingFollower =
      await prisma.activityPubProfileFollowers.findUnique({
        where: followerKey,
      });

    await prisma.activityPubProfileFollowers.upsert({
      where: followerKey,
      create: { profileId: artist.id, actor: actorHref, inboxUrl },
      update: { inboxUrl },
    });

    if (!existingFollower) {
      await prisma.notification.create({
        data: {
          notificationType: "AP_FOLLOW",
          userId: artist.userId,
          metadata: { ap: { actor: actorHref } },
        },
      });
    }

    const guid = crypto.randomBytes(16).toString("hex");
    await ctx.sendActivity(
      { identifier },
      followerActor,
      new Accept({
        id: new URL(`${ctx.getActorUri(identifier).href}#accept-${guid}`),
        actor: ctx.getActorUri(identifier),
        object: follow,
      })
    );

    logger.info(`ActivityPub Accept sent for ${actorHref} → ${identifier}`);

    logger.info(`ActivityPub Follow stored for ${actorHref} → ${identifier}`);
  })
  .on(Create, async (ctx, create) => {
    const actorId = create.actorId;
    if (!actorId) return;

    const loaderOptions = {
      documentLoader: (url: string) =>
        ctx.documentLoader(url, {
          signal: AbortSignal.timeout(MENTION_LOOKUP_TIMEOUT_MS),
        }),
      contextLoader: ctx.contextLoader,
    };

    const object = await create.getObject(loaderOptions);
    if (
      !MENTIONABLE_OBJECT_TYPES.some((type) => object instanceof type) ||
      !object?.id
    ) {
      return;
    }
    if (object.id.origin !== actorId.origin) return;
    if (object.attributionId?.href !== actorId.href) return;
    if (
      actorId.href.length > MAX_AP_URL_LENGTH ||
      object.id.href.length > MAX_AP_URL_LENGTH
    ) {
      return;
    }

    const audience = [
      ...create.toIds,
      ...create.ccIds,
      ...object.toIds,
      ...object.ccIds,
    ];
    if (!audience.some((id) => id.href === PUBLIC_COLLECTION.href)) return;

    const mentionedIdentifiers = new Set<string>();
    let inspectedTags = 0;
    for await (const tag of object.getTags({
      ...loaderOptions,
      suppressError: true,
    })) {
      if (++inspectedTags > MAX_INSPECTED_TAGS) break;
      if (!(tag instanceof Mention)) continue;
      const parsed = ctx.parseUri(tag.href);
      if (parsed?.type === "actor") mentionedIdentifiers.add(parsed.identifier);
    }
    if (mentionedIdentifiers.size === 0) return;

    const profileIds = (
      await Promise.all(
        [...mentionedIdentifiers].map(
          async (identifier) => (await findApProfile(identifier))?.id
        )
      )
    ).filter((id): id is number => id !== undefined);

    const artists = await prisma.profile.findMany({
      where: {
        ...whereForVisibleProfile(),
        id: { in: profileIds },
        activityPub: true,
        allowFediverseMentions: true,
        user: { disabledAt: null },
      },
    });
    if (artists.length === 0) return;

    const actorHref = actorId.href;
    let actorName: string | undefined;
    let actorHandle: string | undefined;
    try {
      const actor = await create.getActor(loaderOptions);
      actorName = actor?.name
        ? toBoundedText(actor.name.toString(), MAX_ACTOR_NAME_LENGTH)
        : undefined;
      const username = actor?.preferredUsername?.toString();
      actorHandle =
        username && AP_USERNAME_REGEX.test(username)
          ? `@${username}@${actorId.host}`
          : undefined;
    } catch (e) {
      logger.warn(
        `ActivityPub mention: actor lookup failed for ${actorHref}: ${e}`
      );
    }

    const objectUrl = object.url instanceof URL ? object.url : object.url?.href;
    const url = [objectUrl, object.id].find(
      (candidate) =>
        candidate?.origin === actorId.origin &&
        (candidate.protocol === "https:" || candidate.protocol === "http:") &&
        candidate.href.length <= MAX_AP_URL_LENGTH
    );
    const summaryIsContentWarning =
      object instanceof Note || object instanceof Question;
    const contentWarning =
      summaryIsContentWarning && object.summary
        ? remoteHtmlToText(object.summary.toString(), AP_MENTION_EXCERPT_LENGTH)
        : undefined;
    const content =
      object.content && !contentWarning
        ? remoteHtmlToText(object.content.toString(), AP_MENTION_EXCERPT_LENGTH)
        : null;
    const objectId = object.id.href;

    for (const artist of artists) {
      const dedupKey = `${AP_MENTION_DEDUP_PREFIX}:${artist.id}:${objectId}`;
      const claimed = await redisClient.set(
        dedupKey,
        "1",
        "EX",
        AP_MENTION_DEDUP_TTL_SECONDS,
        "NX"
      );
      if (!claimed) continue;

      const notification = await prisma.notification
        .create({
          data: {
            notificationType: "AP_MENTION",
            deliveryMethod: "IN_APP",
            userId: artist.userId,
            profileId: artist.id,
            content,
            metadata: {
              ap: {
                actor: actorHref,
                actorName,
                actorHandle,
                objectId,
                url: url?.href,
                ...(contentWarning ? { contentWarning } : {}),
              },
            },
          },
        })
        .catch(async (error) => {
          await redisClient.del(dedupKey);
          throw error;
        });

      if (
        await discardIfDeletedMeanwhile(notification.id, actorHref, objectId)
      ) {
        continue;
      }

      logger.info(
        `ActivityPub mention stored for ${objectId} → ${artist.urlSlug}`
      );
    }
  })
  .on(Undo, async (ctx, undo) => {
    const identifier = ctx.recipient;
    if (!identifier) return;

    const object = await undo.getObject(ctx);
    if (!(object instanceof Follow)) return;

    const parsedId = (await findApProfile(identifier))?.id;
    if (!parsedId || !undo.actorId) return;

    await prisma.activityPubProfileFollowers.deleteMany({
      where: { profileId: parsedId, actor: undo.actorId.href },
    });

    logger.info(`ActivityPub Follow removed for ${undo.actorId.href} via Undo`);
  })
  .on(Delete, async (ctx, del) => {
    const identifier = ctx.recipient;
    const actorId = del.actorId;
    const objectId = del.objectId;
    if (!identifier || !actorId || !objectId) return;

    const urlTooLong =
      actorId.href.length > MAX_AP_URL_LENGTH ||
      objectId.href.length > MAX_AP_URL_LENGTH;

    if (objectId.href === actorId.href) {
      const parsedId = (await findApProfile(identifier))?.id;
      if (parsedId) {
        await prisma.activityPubProfileFollowers.deleteMany({
          where: { profileId: parsedId, actor: actorId.href },
        });
        logger.info(
          `ActivityPub Delete: removed ${actorId.href} from followers`
        );
      }

      if (urlTooLong) return;

      await markMentionsDeleted(actorId.href);
      const { count: mentionCount } = await prisma.notification.deleteMany({
        where: {
          notificationType: "AP_MENTION",
          metadata: { path: ["ap", "actor"], equals: actorId.href },
        },
      });
      if (mentionCount > 0) {
        logger.info(
          `ActivityPub Delete: removed ${mentionCount} mention(s) by ${actorId.href}`
        );
      }
      return;
    }

    if (objectId.origin !== actorId.origin || urlTooLong) return;

    await markMentionsDeleted(actorId.href, objectId.href);
    const { count } = await prisma.notification.deleteMany({
      where: {
        notificationType: "AP_MENTION",
        AND: [
          { metadata: { path: ["ap", "objectId"], equals: objectId.href } },
          { metadata: { path: ["ap", "actor"], equals: actorId.href } },
        ],
      },
    });

    if (count > 0) {
      logger.info(
        `ActivityPub Delete: removed ${count} mention(s) of ${objectId.href}`
      );
    }
  });

federation.setNodeInfoDispatcher(NODEINFO_PATH, async () => {
  const apProfile = { ...whereForVisibleProfile(), activityPub: true };
  const [settings, users, localPosts, releases] = await Promise.all([
    getSiteSettings(),
    prisma.profile.count({ where: apProfile }),
    prisma.post.count({
      where: {
        isDraft: false,
        isPublic: true,
        publishedAt: { lte: new Date() },
        profile: apProfile,
      },
    }),
    prisma.trackGroup.count({
      where: {
        ...whereForVisibleTrackGroup(),
        isPublic: true,
        isHiddenTrackGroupForSongDrafts: false,
        publishedAt: { lte: new Date() },
        profile: apProfile,
      },
    }),
  ]);

  return {
    software: {
      name: "mirlo",
      version: "1.0.0",
      repository: new URL("https://github.com/funmusicplace/mirlo"),
    },
    protocols: ["activitypub"],
    openRegistrations: !settings.isClosedToPublicArtistSignup,
    usage: {
      users: { total: users },
      localPosts: localPosts + releases,
      localComments: 0,
    },
  };
});
