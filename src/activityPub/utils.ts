import { IncomingHttpHeaders } from "http";

import type { Context } from "@fedify/fedify";
import {
  Article,
  Audio,
  Create,
  Hashtag,
  Image,
  Mention,
  PUBLIC_COLLECTION,
} from "@fedify/fedify/vocab";
import { Temporal } from "@js-temporal/polyfill";
import * as cheerio from "cheerio";

import { storedImageVariantUrl } from "../utils/images";
import { ContentImage, resolvePostContent } from "../utils/postContent";

const { API_DOMAIN } = process.env;

export const root = new URL(API_DOMAIN || "http://localhost:3000").hostname;

export const rootArtist = `https://${root}/v1/artists/`;

export type ApProfile = {
  id: number;
  apIdentifier: string | null;
  urlSlug: string;
};

export const apIdentifierForProfile = (
  profile: Pick<ApProfile, "id" | "apIdentifier">
) => profile.apIdentifier ?? `profiles/${profile.id}`;

export const apActorUrl = (profile: Pick<ApProfile, "id" | "apIdentifier">) =>
  `${process.env.API_DOMAIN}/v1/ap/${encodeURI(apIdentifierForProfile(profile))}`;

export const stripHtml = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const REMOTE_HTML_INPUT_LIMIT = 20000;

export const toBoundedText = (text: string, maxLength: number) =>
  Array.from(
    text
      .replace(/\u0000/g, "")
      .replace(/\p{Cs}/gu, "\uFFFD")
      .replace(/\s+/g, " ")
      .trim()
  )
    .slice(0, maxLength)
    .join("");

export const remoteHtmlToText = (html: string, maxLength: number) => {
  const $ = cheerio.load(html.slice(0, REMOTE_HTML_INPUT_LIMIT), null, false);
  $("script, style").remove();
  $("br").replaceWith(" ");
  $("p").append(" ");
  return toBoundedText($.root().text(), maxLength);
};

export const getTemporal = (date?: Date | null) => {
  if (!date) return undefined;
  return Temporal.Instant.fromEpochMilliseconds(date.getTime()) as any;
};

export interface ApMention {
  href: string;
  name: string;
}

export function parseMentionsFromContent(content: string): ApMention[] {
  const mentions: ApMention[] = [];
  const anchorPattern = /<a\s([^>]*)>(.*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = anchorPattern.exec(content)) !== null) {
    const attrs = match[1];
    const inner = match[2];
    const actorMatch = /data-mention-actor="([^"]+)"/.exec(attrs);
    if (!actorMatch) continue;
    const actorId = actorMatch[1];
    const handleMatch = /data-mention-handle="([^"]+)"/.exec(attrs);
    const displayName = inner.replace(/<[^>]+>/g, "").trim();
    mentions.push({
      href: actorId,
      name: handleMatch ? handleMatch[1] : displayName,
    });
  }
  return mentions;
}

export function buildPostCreateActivity(
  ctx: Context<void>,
  profile: ApProfile,
  post: {
    id: number;
    title: string | null;
    content?: string | null;
    images: ContentImage[];
    urlSlug?: string | null;
    publishedAt?: Date | null;
  },
  applicationUrl: string,
  mentions: ApMention[] = []
): Create {
  const content = resolvePostContent(post);
  const identifier = apIdentifierForProfile(profile);
  const actorUri = ctx.getActorUri(identifier);
  const followersUri = ctx.getFollowersUri(identifier);
  const mentionUris = mentions.map((m) => new URL(m.href));
  const ccList = [followersUri, ...mentionUris];
  return new Create({
    id: ctx.getObjectUri(Create, { identifier, activityId: `post-${post.id}` }),
    actor: actorUri,
    to: PUBLIC_COLLECTION,
    ccs: ccList,
    published: getTemporal(post.publishedAt),
    object: new Article({
      id: ctx.getObjectUri(Article, { identifier, postId: String(post.id) }),
      attribution: actorUri,
      name: post.title,
      summary: content ? stripHtml(content).slice(0, 200) + "..." : undefined,
      content: content ?? undefined,
      published: getTemporal(post.publishedAt),
      to: PUBLIC_COLLECTION,
      ccs: ccList,
      url: getPostUrl(applicationUrl, profile.urlSlug, post),
      tags: mentions.map(
        (m) => new Mention({ href: new URL(m.href), name: m.name })
      ),
    }),
  });
}

export const buildHashtags = (tags: string[], applicationUrl: string) =>
  tags
    .filter((tag) => !!tag)
    .map(
      (tag) =>
        new Hashtag({
          name: `#${tag}`,
          href: new URL(
            `${applicationUrl}/releases?tag=${encodeURIComponent(tag)}`
          ),
        })
    );

type APRelease = {
  id: number;
  title?: string | null;
  about?: string | null;
  urlSlug: string;
  releaseDate: Date | null;
  tags: string[];
  cover?: Parameters<typeof storedImageVariantUrl>[0];
};

export function buildReleaseAudio(
  ctx: Context<void>,
  profile: ApProfile,
  release: APRelease,
  applicationUrl: string
): Audio {
  const identifier = apIdentifierForProfile(profile);
  const coverUrl = storedImageVariantUrl(release.cover, 600);
  return new Audio({
    id: ctx.getObjectUri(Audio, {
      identifier,
      releaseId: String(release.id),
    }),
    attribution: ctx.getActorUri(identifier),
    to: PUBLIC_COLLECTION,
    cc: ctx.getFollowersUri(identifier),
    url: new URL(
      `${applicationUrl}/${profile.urlSlug}/release/${release.urlSlug}`
    ),
    name: release.title ?? undefined,
    content: release.about ?? undefined,
    published: getTemporal(release.releaseDate),
    tags: buildHashtags(release.tags, applicationUrl),
    image: coverUrl
      ? new Image({ mediaType: "image/webp", url: new URL(coverUrl) })
      : undefined,
  });
}

export function buildReleaseCreateActivity(
  ctx: Context<void>,
  profile: ApProfile,
  release: APRelease,
  applicationUrl: string
): Create {
  const identifier = apIdentifierForProfile(profile);
  return new Create({
    id: ctx.getObjectUri(Create, {
      identifier,
      activityId: `release-${release.id}`,
    }),
    actor: ctx.getActorUri(identifier),
    to: PUBLIC_COLLECTION,
    cc: ctx.getFollowersUri(identifier),
    published: getTemporal(release.releaseDate),
    object: buildReleaseAudio(ctx, profile, release, applicationUrl),
  });
}

export function getPostUrl(
  applicationUrl: string,
  profileSlug: string,
  post: { urlSlug?: string | null; id: number }
): URL {
  return new URL(
    `/${profileSlug}/posts/${post.urlSlug ?? post.id}`,
    applicationUrl
  );
}

export const headersAreForActivityPub = (
  headers: IncomingHttpHeaders,
  method: "POST" | "GET" | "PUT" | "DELETE"
) => {
  const contentType = headers["content-type"];
  const accept = headers["accept"];

  const isActivityPubMimeType = (header: string | undefined) =>
    header?.includes("application/activity+json") ||
    header?.includes(
      'application/ld+json; profile="https://www.w3.org/ns/activitystreams"'
    );

  if (method === "POST" || method === "PUT") {
    return isActivityPubMimeType(contentType) || isActivityPubMimeType(accept);
  }

  return isActivityPubMimeType(accept);
};

export const decodePathSafely = (path: string) => {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
};

export const NODEINFO_PATH = "/nodeinfo/2.1";

const AP_ACTOR_PATH =
  /^\/v1\/ap\/(?:artists\/[\p{L}\p{N}\p{M}_-]+|profiles\/[1-9]\d{0,8})(?:\/(?:outbox|followers|following|inbox|activities|posts|releases)(?:\/[\p{L}\p{N}\p{M}_-]+)?)?$/u;

const UNENCODED_OUTBOX_URL =
  /^\/v1\/ap\/(artists|profiles)\/([^/?]+)\/outbox(\?.*)?$/;

export const rewriteOutboxUrl = (url: string) =>
  url.replace(UNENCODED_OUTBOX_URL, "/v1/ap/$1%2F$2/outbox$3");

export const isValidActivityPubEndpoint = (path: string) => {
  return (
    AP_ACTOR_PATH.test(decodePathSafely(path)) ||
    /^\/.well-known\/(webfinger|nodeinfo)/.test(path) ||
    path === NODEINFO_PATH
  );
};
