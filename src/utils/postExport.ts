import prisma from "@mirlo/prisma";
import { Prisma } from "@mirlo/prisma/client";
import * as cheerio from "cheerio";
import filenamify from "filenamify";
import { compact, uniq } from "lodash";
import TurndownService from "turndown";

import { ExportEntry, storedImageEntry } from "./exportFiles";
import {
  ownWidgetOrigins,
  stripWidgetHosts,
  widgetBaseUrl,
  WIDGET_PATH,
} from "./postContent";

const POSTS_FOLDER = "posts";
const POST_PAGE_FILE_NAME = "index.md";
const POST_IMAGES_FOLDER = "images";
const FEATURED_IMAGE_FILE_NAME = "featured";
const FOLLOWERS_AUDIENCE = "followers";
const POST_FOLDER_MAX_LENGTH = 80;

const tierSelect = {
  select: { name: true, isDefaultTier: true },
} as const;

const postExportInclude = {
  images: { where: { deletedAt: null }, include: { image: true } },
  featuredImage: true,
  minimumSubscriptionTier: tierSelect,
  postSubscriptionTiers: {
    orderBy: { profileSubscriptionTierId: "asc" },
    include: { profileSubscriptionTier: tierSelect },
  },
} satisfies Prisma.PostInclude;

const turndown = new TurndownService({
  headingStyle: "atx",
  codeBlockStyle: "fenced",
});
turndown.keep(["iframe", "table", "del", "s", "strike"]);

type ExportPost = Prisma.PostGetPayload<{ include: typeof postExportInclude }>;

type PlayerTrack = {
  id: number;
  order: number;
  title: string | null;
  trackGroupId: number;
};

type ExportedPlayer =
  | { type: "trackGroup"; src: string; releaseId: number }
  | {
      type: "track";
      src: string;
      releaseId: number;
      order: number;
      title: string | null;
    };

type PlayerContext = { origins: string[]; tracks: Map<number, PlayerTrack> };

const postDate = (post: ExportPost) =>
  post.publishedAt.toISOString().slice(0, 10);

const postFolderNames = (posts: ExportPost[]) => {
  const taken = new Set<string>();
  return new Map(
    posts.map((post) => {
      const base = filenamify(`${postDate(post)} ${post.title.trim()}`, {
        maxLength: POST_FOLDER_MAX_LENGTH,
      }).replace(/[ .]+$/, "");
      let name = base;
      for (let suffix = 2; taken.has(name.toLowerCase()); suffix += 1) {
        name = `${base} (${suffix})`;
      }
      taken.add(name.toLowerCase());
      return [post.id, `${POSTS_FOLDER}/${name}`];
    })
  );
};

const exportedPlayer = (
  type: string,
  id: number,
  src: string,
  tracks: Map<number, PlayerTrack>
): ExportedPlayer | null => {
  if (type === "merch") {
    return null;
  }
  if (type === "trackGroup") {
    return { type, src, releaseId: id };
  }
  const track = tracks.get(id);
  return track
    ? {
        type: "track",
        src,
        releaseId: track.trackGroupId,
        order: track.order,
        title: track.title,
      }
    : null;
};

const exportedContent = (
  content: string | null,
  imagePaths: Map<string, string>,
  context: PlayerContext
) => {
  const players = new Map<string, ExportedPlayer>();
  if (!content) {
    return { content, players: [] };
  }
  const $ = cheerio.load(
    stripWidgetHosts(content, context.origins),
    null,
    false
  );
  $("iframe[src]").each((_, element) => {
    const [path, type, id] =
      ($(element).attr("src") ?? "").match(WIDGET_PATH) ?? [];
    if (!path) {
      return;
    }
    const src = `${widgetBaseUrl()}${$(element).attr("src")}`;
    $(element).attr("src", src);
    const player = exportedPlayer(type, Number(id), src, context.tracks);
    if (player) {
      players.set(src, player);
    }
  });
  $("img[data-image-id]").each((_, element) => {
    const path = imagePaths.get($(element).attr("data-image-id") ?? "");
    if (path) {
      $(element).attr("src", path);
    }
  });
  return { content: $.html(), players: [...players.values()] };
};

const withPlayerLinks = (html: string) => {
  const $ = cheerio.load(html, null, false);
  $("iframe[src]").each((_, element) => {
    const src = $(element).attr("src") ?? "";
    $(element).after($("<p>").append($("<a>").attr("href", src).text(src)));
  });
  return $.html();
};

const markdownContent = (content: string | null) =>
  content ? turndown.turndown(withPlayerLinks(content)) : "";

const exportedTier = (tier: { name: string; isDefaultTier: boolean }) => ({
  name: tier.name,
  isFollowTier: tier.isDefaultTier,
});

const exportedAudience = (post: ExportPost) =>
  post.isPublic
    ? { minimumSubscriptionTier: null, subscriptionTiers: [] }
    : {
        minimumSubscriptionTier: post.minimumSubscriptionTier
          ? exportedTier(post.minimumSubscriptionTier)
          : null,
        subscriptionTiers: compact(
          post.postSubscriptionTiers.map((row) => row.profileSubscriptionTier)
        ).map(exportedTier),
      };

const audienceNames = (post: ExportPost) => {
  const { minimumSubscriptionTier, subscriptionTiers } = exportedAudience(post);
  const names = uniq(
    compact([minimumSubscriptionTier, ...subscriptionTiers]).map(
      (tier) => tier.name
    )
  );
  return names.length > 0 ? names : [FOLLOWERS_AUDIENCE];
};

const frontMatter = (fields: Record<string, unknown>) =>
  [
    "---",
    ...Object.entries(fields)
      .filter(([, value]) => value !== undefined && value !== null)
      .map(([key, value]) => `${key}: ${JSON.stringify(value)}`),
    "---",
  ].join("\n");

const postPage = (
  post: ExportPost,
  content: string | null,
  featuredImage: string | undefined
) =>
  `${frontMatter({
    title: post.title,
    date: post.publishedAt.toISOString(),
    slug: post.urlSlug,
    draft: post.isDraft,
    featured_image: featuredImage,
    featured_image_credit: post.featuredImageCredit,
    audience: post.isPublic ? undefined : audienceNames(post),
  })}\n\n${markdownContent(content)}\n`;

const exportPost = (
  post: ExportPost,
  folder: string,
  context: PlayerContext
) => {
  const files: ExportEntry[] = [];
  const relative = (file: ExportEntry) => file.name.slice(folder.length + 1);
  const imagePaths = new Map<string, string>();
  const featured = storedImageEntry(
    post.featuredImage,
    `${folder}/${FEATURED_IMAGE_FILE_NAME}`
  );
  if (featured && post.featuredImage) {
    files.push(featured);
    imagePaths.set(post.featuredImage.id, relative(featured));
  }
  for (const { image } of post.images) {
    const file = imagePaths.has(image.id)
      ? null
      : storedImageEntry(image, `${folder}/${POST_IMAGES_FOLDER}/${image.id}`);
    if (file) {
      files.push(file);
      imagePaths.set(image.id, relative(file));
    }
  }
  const { content, players } = exportedContent(
    post.content,
    imagePaths,
    context
  );
  files.push({
    name: `${folder}/${POST_PAGE_FILE_NAME}`,
    data: postPage(post, content, featured ? relative(featured) : undefined),
  });

  return {
    files,
    exported: {
      id: post.id,
      folder,
      title: post.title,
      urlSlug: post.urlSlug,
      publishedAt: post.publishedAt.toISOString(),
      isDraft: post.isDraft,
      isPublic: post.isPublic,
      shouldSendEmail: post.shouldSendEmail,
      ...exportedAudience(post),
      content,
      featuredImage: featured ? relative(featured) : null,
      featuredImageCredit: post.featuredImageCredit,
      players,
    },
  };
};

export type ExportedPost = ReturnType<typeof exportPost>["exported"];

const playerContext = async (
  posts: ExportPost[],
  profileId: number
): Promise<PlayerContext> => {
  const origins = await ownWidgetOrigins();
  const trackIds = posts.flatMap((post) => {
    const $ = cheerio.load(
      stripWidgetHosts(post.content ?? "", origins),
      null,
      false
    );
    return $("iframe[src]")
      .toArray()
      .flatMap((element) => {
        const [, type, id] =
          ($(element).attr("src") ?? "").match(WIDGET_PATH) ?? [];
        return type === "track" ? [Number(id)] : [];
      });
  });
  const tracks = await prisma.track.findMany({
    where: { id: { in: uniq(trackIds) }, trackGroup: { profileId } },
    select: { id: true, order: true, title: true, trackGroupId: true },
  });
  return { origins, tracks: new Map(tracks.map((track) => [track.id, track])) };
};

export const buildPostExportFiles = async (profileId: number) => {
  const posts = await prisma.post.findMany({
    where: { profileId },
    include: postExportInclude,
    orderBy: [{ publishedAt: "asc" }, { id: "asc" }],
  });
  const folders = postFolderNames(posts);
  const context = await playerContext(posts, profileId);
  const files: ExportEntry[] = [];
  const exported = [];
  for (const post of posts) {
    const result = exportPost(post, folders.get(post.id)!, context);
    files.push(...result.files);
    exported.push(result.exported);
  }
  return { files, posts: exported };
};
