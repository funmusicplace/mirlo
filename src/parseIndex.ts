import fs from "fs";
import path from "node:path";

import prisma from "@mirlo/prisma";
import { Client, User } from "@mirlo/prisma/client";
import * as cheerio from "cheerio";
import { Request } from "express";

import { findActivityPubAlternate } from "./activityPub/pageAlternate";
import logger from "./logger";
import {
  appendInstanceFontFaces,
  instanceFontVariables,
} from "./parseIndex/fonts";
import {
  registerProfileHydration,
  registerPostHydration,
  registerTrackGroupHydration,
  registerTrackHydration,
  appendHydrationScript,
  HydrationData,
} from "./parseIndex/hydrations";
import {
  fetchProfileMetadata,
  fetchAlbumMetadata,
  fetchPostMetadata,
  fetchMerchMetadata,
  fetchSubscriptionTierMetadata,
  fetchFundraiserMetadata,
  htmlToSummary,
} from "./parseIndex/metadata";
import {
  matchRoute as matchRoutePattern,
  type MatchedRoute,
  splitPathIntoSegments,
} from "./parseIndex/routeMatcher";
import {
  buildMusicGroupSchema,
  buildArticleSchema,
  buildMusicRecordingSchema,
  buildMusicAlbumSchema,
} from "./parseIndex/schemas";
import {
  getPostWidget,
  getTrackGroupWidget,
  getTrackWidget,
} from "./parseIndex/widgetUrls";
import { serializeProfile } from "./serializers/artist";
import { serializeInstanceLogo } from "./serializers/instanceLogo";
import { serializeInstanceSettings } from "./serializers/instanceSettings";
import { postInclude } from "./serializers/post";
import {
  findProfileIdForURLSlug,
  resolveProfileImageUrl,
  whereForVisibleProfile,
} from "./utils/artist";
import { fundraiserPageUrl } from "./utils/clientUrl";
import { getClient } from "./utils/getClient";
import { storedImageFileUrl, storedImageVariantUrl } from "./utils/images";
import { merchImageUrl } from "./utils/merch";
import {
  payeeFlagsInclude,
  paymentFlagsSelect,
} from "./utils/payments/paymentAccount";
import {
  getCanUserSeePostContent,
  loadPurchasesForPostTracks,
} from "./utils/postAccess";
import {
  ProfileCapability,
  profileTypeHasCapability,
} from "./utils/profileCapabilities";
import {
  joinArtistNames,
  resolveReleaseArtists,
  resolveTrackArtists,
  trackArtistText,
  trackGroupArtistsInclude,
} from "./utils/releaseArtists";
import {
  SettingsType,
  getSiteSettings,
  resolveInstanceName,
} from "./utils/settings";
import {
  trackGroupPublishedObject,
  whereForPublishedTrackGroups,
  whereForTrackGroupVisibleTo,
  whereForVisibleTrackGroup,
} from "./utils/trackGroup";
import { getAvailableLanguages } from "./utils/transifexLanguages";
import { serializeLoggedInUser, userSelect } from "./utils/user";
import { wherePublishedYearGrid } from "./utils/yearGrid";

type RouteParams = Record<string, string | number | undefined>;

type RouteContext<T extends RouteParams = RouteParams> = {
  $: cheerio.CheerioAPI;
  client: Client;
  instanceName: string;
  defaultImageUrl: string;
  avatarUrl?: string;
  params: T;
  req?: Request;
  hydrations: HydrationData[];
};

type RouteHandler<T extends RouteParams = RouteParams> = (
  context: RouteContext<T>
) => Promise<void>;

type PlayerEmbed = {
  url: string;
  width: number;
  height: number;
};

export type PageMetadata = {
  title: string;
  description: string;
  url: string;
  imageUrl?: string;
  isAlbum?: boolean;
  isSong?: boolean;
  ogVideo?: PlayerEmbed;
  twitterPlayer?: PlayerEmbed;
  rss?: string;
  largeImage?: boolean;
  color?: string;
  profileName?: string;
  profileUrl?: string;
  releaseDate?: string;
  duration?: number;
  trackCount?: number;
  tracks?: Array<{ title: string; duration?: number; url: string }>;
  schemas?: string[];
};

const twitterCard = (metadata: PageMetadata) => {
  if (metadata.isAlbum || metadata.twitterPlayer) {
    return "player";
  }
  return metadata.largeImage ? "summary_large_image" : "summary";
};

const determineType = (metadata: PageMetadata) => {
  if (metadata.isAlbum) {
    return "music.album";
  }
  if (metadata.isSong) {
    return "music.song";
  }
  return "article";
};

const mirloDefaultDescription = "Buy and sell music directly from musicians.";
const mirloDefaultImagePath = "default-meta-image.webp";

const instanceShareImageUrl = (settings: SettingsType, client: Client) => {
  const logo = settings.logo?.extension === "png" ? settings.logo : null;
  return (
    storedImageVariantUrl(settings.splashImage, 1280) ??
    serializeInstanceLogo(logo)?.url ??
    `${client.applicationUrl}/${mirloDefaultImagePath}`
  );
};

const appendRelMeLinks = ($: cheerio.CheerioAPI, links: { url: string }[]) => {
  links
    .filter((link) => /^https?:\/\//i.test(link?.url ?? ""))
    .forEach((link) => {
      $("head").append($("<link>").attr({ rel: "me", href: link.url }));
    });
};

const buildOpenGraphTags = (
  $: cheerio.CheerioAPI,
  instanceName: string,
  metadata: PageMetadata & { defaultImageUrl: string }
) => {
  const {
    title,
    description,
    url,
    imageUrl,
    rss,
    ogVideo,
    twitterPlayer,
    profileName,
    defaultImageUrl,
    schemas = [],
  } = metadata;

  // Truncate description to 160 chars for meta description (SERP snippet)
  const metaDescription =
    description.length > 160
      ? `${description.substring(0, 160)}...`
      : description;

  const image = imageUrl || defaultImageUrl;
  const tags: [string, Record<string, string | null>][] = [
    ["link", { rel: "canonical", href: url }],
    ["meta", { property: "og:type", content: determineType(metadata) }],
    ["meta", { property: "og:title", content: title }],
    ["meta", { property: "og:description", content: description }],
    ["meta", { name: "description", content: metaDescription }],
    [
      "meta",
      { property: "og:site_name", content: profileName || instanceName },
    ],
    ["meta", { property: "og:url", content: url }],
    ["meta", { name: "twitter:title", content: title }],
    ["meta", { name: "twitter:description", content: description }],
    [
      "meta",
      {
        name: "twitter:card",
        content: twitterCard(metadata),
      },
    ],
    ["meta", { property: "og:image", content: image }],
    ["meta", { name: "twitter:image", content: image }],
    ["meta", { name: "theme-color", content: metadata.color ?? null }],
    [
      "meta",
      { name: "msapplication-TileColor", content: metadata.color ?? null },
    ],
  ];
  if (rss) {
    tags.push([
      "link",
      { rel: "alternate", type: "application/rss+xml", href: rss },
    ]);
  }
  tags.push([
    "link",
    {
      rel: "alternate",
      type: "application/json+oembed",
      href: `${process.env.API_DOMAIN}/v1/oembed?url=${encodeURIComponent(url)}`,
      title: "oEmbed",
    },
  ]);
  if (ogVideo) {
    tags.push(
      ["meta", { name: "medium", content: "video" }],
      ["meta", { name: "video_height", content: `${ogVideo.height}` }],
      ["meta", { name: "video_width", content: `${ogVideo.width}` }],
      ["meta", { name: "generator", content: "Mirlo" }],
      ["meta", { property: "og:video:height", content: `${ogVideo.height}` }],
      ["meta", { property: "og:video:width", content: `${ogVideo.width}` }],
      ["meta", { property: "og:video", content: ogVideo.url }],
      ["meta", { property: "og:video:type", content: "text/html" }],
      ["meta", { property: "og:video:secure_url", content: ogVideo.url }]
    );
  }
  if (twitterPlayer) {
    tags.push(
      ["meta", { property: "twitter:player", content: twitterPlayer.url }],
      [
        "meta",
        {
          property: "twitter:player:height",
          content: `${twitterPlayer.height}`,
        },
      ],
      [
        "meta",
        { property: "twitter:player:width", content: `${twitterPlayer.width}` },
      ]
    );
  }

  const head = $("head");
  $("title").text(
    title && title !== instanceName
      ? `${title} | ${instanceName}`
      : instanceName
  );
  $("body > noscript")
    .first()
    .prepend($("<h1>").text(title), $("<p>").text(description));
  tags.forEach(([tag, attrs]) => {
    head.append($(`<${tag}>`).attr(attrs));
  });
  schemas.forEach((schema) => {
    head.append($('<script type="application/ld+json">').text(schema));
  });
};

const handleReleasesPage: RouteHandler = async ({
  $,
  client,
  instanceName,
  defaultImageUrl,
}) => {
  buildOpenGraphTags($, instanceName, {
    title: `${instanceName} Releases`,
    description: `The latest releases on ${instanceName}`,
    url: `${client.applicationUrl}/releases`,
    rss: `${process.env.API_DOMAIN}/v1/trackGroups?format=rss`,
    defaultImageUrl,
  });
};

type ProfileParams = { profileSlug: string };
const handleProfile: RouteHandler<ProfileParams> = async ({
  $,
  client,
  instanceName,
  defaultImageUrl,
  avatarUrl,
  params: { profileSlug },
  hydrations,
}) => {
  const profile = await fetchProfileMetadata(profileSlug);
  if (!profile) return;

  const profileUrl = `${client.applicationUrl}/${profile.urlSlug}`;
  const title = profile.name || `A ${instanceName} Profile`;
  const description =
    profile.bio || profile.shortDescription || `A profile on ${instanceName}`;
  const schema = buildMusicGroupSchema({
    title,
    description,
    url: profileUrl,
    imageUrl: avatarUrl,
    profileUrl,
  });

  registerProfileHydration(hydrations, profile);

  buildOpenGraphTags($, instanceName, {
    title,
    description,
    url: profileUrl,
    imageUrl: avatarUrl,
    profileName: profile.name,
    schemas: [schema],
    defaultImageUrl,
  });
};

type PostParams = { profileSlug: string; postId?: number; postSlug?: string };

const findPost = (profileSlug: string, postId?: number, postSlug?: string) => {
  if (postId) {
    return fetchPostMetadata(profileSlug, { id: postId });
  }
  if (postSlug) {
    return fetchPostMetadata(profileSlug, { slug: postSlug });
  }
  return null;
};

// Hydrate the public Post page so the client renders without a load
// flash on direct page load (mirrors the `__MIRLO_AUTH__` user-hydration
// pattern). Refetched as a single full post with user-scoped purchase
// info so `serializePost` produces the same shape as `/v1/posts/{id}`.
const hydratePost = async (
  hydrations: HydrationData[],
  postId: number,
  user: User | undefined
) => {
  const fullPost = await prisma.post.findFirst({
    where: {
      id: postId,
      publishedAt: { lte: new Date() },
      isDraft: false,
      OR: [{ profileId: null }, { profile: whereForVisibleProfile() }],
    },
    include: postInclude(),
  });
  if (!fullPost) {
    return;
  }
  try {
    const canSeeContent = await getCanUserSeePostContent(user, fullPost);
    const { userTrackGroupPurchases, userTrackPurchases } =
      await loadPurchasesForPostTracks(user, fullPost);
    registerPostHydration(
      hydrations,
      fullPost,
      userTrackGroupPurchases,
      userTrackPurchases,
      canSeeContent
    );
  } catch (err) {
    logger.error("Error appending __MIRLO_POST__:", err);
  }
};

const handlePost: RouteHandler<PostParams> = async ({
  $,
  client,
  instanceName,
  defaultImageUrl,
  avatarUrl,
  req,
  hydrations,
  params: { profileSlug, postId, postSlug },
}) => {
  const profile = await fetchProfileMetadata(profileSlug);
  if (!profile) return;

  registerProfileHydration(hydrations, profile, {
    partial: !!(postId || postSlug),
  });

  const profileName = profile.name || `A ${instanceName} Profile`;
  const rss = `${process.env.API_DOMAIN}/v1/artists/${profile.urlSlug}/feed?format=rss`;

  const post = await findPost(profileSlug, postId, postSlug);

  if (!post) {
    // Index of all posts
    buildOpenGraphTags($, instanceName, {
      title: profileName,
      rss,
      description: `All posts by ${profileName} on ${instanceName}`,
      url: `${client.applicationUrl}/${profile.urlSlug}/posts`,
      imageUrl: avatarUrl,
      defaultImageUrl,
    });
    return;
  }

  const postUrl = `${client.applicationUrl}/${post.profile?.urlSlug}/posts/${post.id}`;
  const postDescription = `A post by ${profileName}`;
  const postCreatedDate = (post.createdAt ?? new Date())
    .toISOString()
    .split("T")[0];
  const imageUrl = post.featuredImage
    ? storedImageFileUrl(post.featuredImage)
    : avatarUrl;
  const player =
    post.tracks.length > 0
      ? { url: getPostWidget(client, post.id), width: 560, height: 315 }
      : undefined;

  const schema = buildArticleSchema({
    title: post.title,
    description: postDescription,
    url: postUrl,
    imageUrl,
    profileName,
    releaseDate: postCreatedDate,
  });

  buildOpenGraphTags($, instanceName, {
    title: post.title,
    rss,
    description: postDescription,
    url: postUrl,
    imageUrl,
    ogVideo: player,
    twitterPlayer: player,
    profileName,
    releaseDate: postCreatedDate,
    schemas: [schema],
    defaultImageUrl,
  });

  await hydratePost(hydrations, post.id, req?.user as User | undefined);
};

type MerchParams = { profileSlug: string; merchId?: string };
const handleMerch: RouteHandler<MerchParams> = async ({
  $,
  client,
  instanceName,
  defaultImageUrl,
  avatarUrl,
  params: { profileSlug, merchId },
  hydrations,
}) => {
  const profile = await fetchProfileMetadata(profileSlug);
  if (!profile) return;

  registerProfileHydration(hydrations, profile);

  const profileName = profile.name || `A ${instanceName} Profile`;
  const rss = `${process.env.API_DOMAIN}/v1/artists/${profile.urlSlug}/feed?format=rss`;

  // Try to find specific merch - first try as ID, then as slug
  let merch = null;
  if (merchId) {
    try {
      merch = await fetchMerchMetadata(profileSlug, { id: merchId });
    } catch {
      // ID format invalid (not a UUID), try as slug
      merch = await fetchMerchMetadata(profileSlug, { slug: merchId });
    }
  }

  if (merch) {
    const coverUrl = merchImageUrl(merch.images?.[0], 600);
    const merchUrl = `${client.applicationUrl}/${merch.profile?.urlSlug}/merch/${merch.id}`;
    const merchDescription = `Merch by ${profileName}`;

    const schema = buildArticleSchema({
      title: merch.title,
      description: merchDescription,
      url: merchUrl,
      imageUrl: coverUrl ?? avatarUrl,
      profileName,
    });

    buildOpenGraphTags($, instanceName, {
      title: merch.title,
      description: merchDescription,
      url: merchUrl,
      imageUrl: coverUrl ?? avatarUrl,
      rss,
      profileName,
      schemas: [schema],
      defaultImageUrl,
    });
  } else {
    // Index of all merch
    buildOpenGraphTags($, instanceName, {
      title: `${profileName} merch`,
      description: `All merch by ${profileName} on ${instanceName}`,
      url: `${client.applicationUrl}/${profile?.urlSlug}/merch`,
      imageUrl: avatarUrl,
      rss,
      defaultImageUrl,
    });
  }
};

type AlbumParams = {
  profileSlug: string;
  albumSlug?: string;
  trackId?: number;
};
type AlbumMetadata = NonNullable<
  Awaited<ReturnType<typeof fetchAlbumMetadata>>
>;
type ReleaseArtists = ReturnType<
  typeof resolveReleaseArtists
>["releaseArtists"];

const describeTrack = (
  { $, client, instanceName, defaultImageUrl, hydrations }: RouteContext,
  tg: AlbumMetadata,
  track: AlbumMetadata["tracks"][number],
  releaseArtists: ReleaseArtists
) => {
  const trackArtistName = trackArtistText(
    resolveTrackArtists(track.trackArtists, releaseArtists)
  );

  registerTrackHydration(hydrations, {
    ...track,
    trackGroup: { ...tg, tracks: undefined },
  });

  const coverUrl = storedImageVariantUrl(track.image ?? tg.cover, 600);
  const trackUrl = `${client.applicationUrl}/${tg.profile?.urlSlug}/release/${tg.urlSlug}/tracks/${track.id}`;
  const releaseDate = tg.releaseDate?.toISOString().split("T")[0] || "";
  const title = track.title ?? `A track on ${instanceName}`;
  const description = `A track by ${trackArtistName}\nReleased ${releaseDate}`;

  const schema = buildMusicRecordingSchema({
    title,
    description,
    url: trackUrl,
    imageUrl: coverUrl,
    profileName: trackArtistName,
    profileUrl: `${client.applicationUrl}/${tg.profile?.urlSlug}`,
    releaseDate,
    duration: track.audio?.duration || undefined,
  });

  buildOpenGraphTags($, instanceName, {
    title,
    description,
    url: trackUrl,
    imageUrl: coverUrl,
    isSong: true,
    ogVideo: {
      url: getTrackWidget(client, track.id),
      width: 400,
      height: 140,
    },
    twitterPlayer: {
      url: getTrackWidget(client, track.id, "card"),
      width: 560,
      height: 315,
    },
    profileName: trackArtistName,
    releaseDate,
    schemas: [schema],
    defaultImageUrl,
  });
};

const describeAlbum = (
  { $, client, instanceName, defaultImageUrl }: RouteContext,
  tg: AlbumMetadata,
  releaseArtists: ReleaseArtists
) => {
  const releaseArtistName = joinArtistNames(releaseArtists);
  const coverUrl = storedImageVariantUrl(tg.cover, 600);
  const releaseDate = tg.releaseDate?.toISOString().split("T")[0] || "";
  const albumUrl = `${client.applicationUrl}/${tg.profile?.urlSlug}/release/${tg.urlSlug}`;
  const title = tg.title ?? `${instanceName} Album`;

  const tracksList = tg.tracks.map((track) => ({
    title: track.title ?? "Untitled Track",
    duration: track.audio?.duration || undefined,
    url: `${albumUrl}/tracks/${track.id}`,
  }));

  let description = `An album by ${releaseArtistName}\nReleased ${releaseDate}`;

  if (tg.about) {
    description += `\n${tg.about}`;
  }

  const schema = buildMusicAlbumSchema({
    title,
    description,
    url: albumUrl,
    imageUrl: coverUrl,
    profileName: releaseArtistName,
    profileUrl: `${client.applicationUrl}/${tg.profile?.urlSlug}`,
    releaseDate,
    trackCount: tg.tracks.length,
    tracks: tracksList,
  });

  buildOpenGraphTags($, instanceName, {
    title,
    description,
    url: albumUrl,
    imageUrl: coverUrl,
    isAlbum: true,
    ogVideo: {
      url: getTrackGroupWidget(client, tg.id),
      width: 400,
      height: 140,
    },
    twitterPlayer: {
      url: getTrackGroupWidget(client, tg.id, "card"),
      width: 560,
      height: 315,
    },
    profileName: releaseArtistName,
    releaseDate,
    schemas: [schema],
    defaultImageUrl,
  });
};

const handleAlbum: RouteHandler<AlbumParams> = async (context) => {
  const {
    params: { profileSlug, albumSlug, trackId },
    hydrations,
  } = context;
  if (!albumSlug) {
    // /artist/releases index - handled by artist profile
    return;
  }

  const tg = await fetchAlbumMetadata(profileSlug, albumSlug);
  if (!tg) return;

  const profile = await fetchProfileMetadata(profileSlug);
  if (!profile) return;

  registerProfileHydration(hydrations, profile, { partial: true });
  registerTrackGroupHydration(hydrations, tg);
  const { releaseArtists } = resolveReleaseArtists(
    tg.trackGroupArtists,
    tg.profile
  );

  if (!trackId) {
    describeAlbum(context, tg, releaseArtists);
    return;
  }
  const track = tg.tracks.find((t) => t.id === trackId);
  if (track) {
    describeTrack(context, tg, track, releaseArtists);
  }
};

type SupportParams = { profileSlug: string; tierId?: string };
const handleSupport: RouteHandler<SupportParams> = async ({
  $,
  client,
  instanceName,
  defaultImageUrl,
  avatarUrl,
  params: { profileSlug, tierId },
  hydrations,
}) => {
  const profile = await fetchProfileMetadata(profileSlug);
  if (!profile) return;

  registerProfileHydration(hydrations, profile);

  const profileName = profile.name || `A ${instanceName} Profile`;
  const rss = `${process.env.API_DOMAIN}/v1/artists/${profile.urlSlug}/feed?format=rss`;
  const supportUrl = `${client.applicationUrl}/${profile.urlSlug}/support`;
  const supportDescription = `Support ${profileName} on ${instanceName}`;

  const tier = tierId
    ? await fetchSubscriptionTierMetadata(profileSlug, tierId)
    : null;

  if (tier) {
    const tierUrl = `${supportUrl}/${tier.urlSlug ?? tier.id}`;
    const tierDescription = tier.description
      ? `${supportDescription}\n${tier.description}`
      : supportDescription;
    const imageUrl =
      storedImageVariantUrl(tier.images[0]?.image, 1200) ?? avatarUrl;

    const schema = buildArticleSchema({
      title: tier.name,
      description: tierDescription,
      url: tierUrl,
      imageUrl,
      profileName,
      releaseDate: tier.createdAt.toISOString().split("T")[0],
    });

    buildOpenGraphTags($, instanceName, {
      title: tier.name,
      description: tierDescription,
      url: tierUrl,
      imageUrl,
      rss,
      profileName,
      schemas: [schema],
      defaultImageUrl,
    });
    return;
  }

  buildOpenGraphTags($, instanceName, {
    title: profileName,
    description: supportDescription,
    url: supportUrl,
    imageUrl: avatarUrl,
    rss,
    defaultImageUrl,
  });
};

type FundraiserParams = { profileSlug: string; fundraiserSlug: string };
const handleFundraiser: RouteHandler<FundraiserParams> = async ({
  $,
  client,
  instanceName,
  defaultImageUrl,
  avatarUrl,
  params: { profileSlug, fundraiserSlug },
  hydrations,
}) => {
  const profile = await fetchProfileMetadata(profileSlug);
  if (!profile) return;

  registerProfileHydration(hydrations, profile);

  const profileName = profile.name || `A ${instanceName} Profile`;
  const rss = `${process.env.API_DOMAIN}/v1/artists/${profile.urlSlug}/feed?format=rss`;
  const fundraiser = await fetchFundraiserMetadata(profileSlug, fundraiserSlug);

  if (!fundraiser) {
    buildOpenGraphTags($, instanceName, {
      title: profileName,
      description: `${profileName} on ${instanceName}`,
      url: `${client.applicationUrl}/${profile.urlSlug}`,
      imageUrl: avatarUrl,
      rss,
      defaultImageUrl,
    });
    return;
  }

  const fundraiserUrl = fundraiserPageUrl(
    client.applicationUrl,
    profile,
    fundraiser
  );
  const description =
    (fundraiser.description && htmlToSummary(fundraiser.description)) ||
    `A fundraiser by ${profileName} on ${instanceName}`;
  const imageUrl =
    storedImageVariantUrl(fundraiser.images[0]?.image, 1280) ?? avatarUrl;

  const schema = buildArticleSchema({
    title: fundraiser.name,
    description,
    url: fundraiserUrl,
    imageUrl,
    profileName,
    releaseDate: fundraiser.createdAt.toISOString().split("T")[0],
  });

  buildOpenGraphTags($, instanceName, {
    title: fundraiser.name,
    description,
    url: fundraiserUrl,
    imageUrl,
    rss,
    profileName,
    schemas: [schema],
    defaultImageUrl,
  });
};

type ProfileReleasesParams = { profileSlug: string };
const handleProfileReleases: RouteHandler<ProfileReleasesParams> = async ({
  $,
  client,
  instanceName,
  defaultImageUrl,
  avatarUrl,
  params: { profileSlug },
  hydrations,
}) => {
  const profile = await fetchProfileMetadata(profileSlug);
  if (!profile) return;

  registerProfileHydration(hydrations, profile);

  const profileName = profile.name || `A ${instanceName} Profile`;
  const rss = `${process.env.API_DOMAIN}/v1/artists/${profile.urlSlug}/feed?format=rss`;

  buildOpenGraphTags($, instanceName, {
    title: `${profileName} releases`,
    description: `All releases by ${profileName} on ${instanceName}`,
    url: `${client.applicationUrl}/${profile?.urlSlug}/releases`,
    imageUrl: avatarUrl,
    rss,
    defaultImageUrl,
  });
};

type YearGridParams = { profileSlug: string; year: number };
const handleYearGrid: RouteHandler<YearGridParams> = async (context) => {
  const {
    $,
    client,
    instanceName,
    defaultImageUrl,
    avatarUrl,
    params: { profileSlug, year },
  } = context;
  const profileId = await findProfileIdForURLSlug(profileSlug);
  const grid =
    profileId &&
    (await prisma.yearGrid.findFirst({
      where: wherePublishedYearGrid(profileId, year),
      include: {
        profile: { select: { name: true, urlSlug: true } },
        ogImage: true,
      },
    }));
  if (!grid) {
    return handleDefault(context);
  }

  const profileName = grid.profile.name || grid.profile.urlSlug;
  buildOpenGraphTags($, instanceName, {
    title: grid.headline ?? `My ${year} in music`,
    description:
      grid.description ??
      `${profileName}'s ${year} in music on ${instanceName}`,
    url: `${client.applicationUrl}/${grid.profile.urlSlug}/${year}`,
    imageUrl: grid.ogImage ? storedImageFileUrl(grid.ogImage) : avatarUrl,
    largeImage: !!grid.ogImage,
    profileName,
    defaultImageUrl,
  });
};

type AuthPageType = "login" | "signup";
type AuthParams = { pageType: AuthPageType };
const handleAuthPage: RouteHandler<AuthParams> = async ({
  $,
  client,
  instanceName,
  defaultImageUrl,
  params: { pageType },
}) => {
  const title =
    pageType === "login"
      ? `Log in to ${instanceName}`
      : `Sign up to ${instanceName}`;
  buildOpenGraphTags($, instanceName, {
    title,
    description: mirloDefaultDescription,
    url: `${client.applicationUrl}/${pageType}`,
    defaultImageUrl,
  });
};

const handleDefault: RouteHandler = async ({
  $,
  client,
  instanceName,
  defaultImageUrl,
}) => {
  buildOpenGraphTags($, instanceName, {
    title: instanceName,
    description: mirloDefaultDescription,
    url: client.applicationUrl,
    defaultImageUrl,
  });
};

type TrackWidgetParams = { trackId: number };
const handleTrackWidget: RouteHandler<TrackWidgetParams> = async ({
  params: { trackId },
  hydrations,
}) => {
  const track = await prisma.track.findFirst({
    where: { id: trackId, trackGroup: whereForTrackGroupVisibleTo() },
    include: {
      trackGroup: {
        include: {
          trackGroupArtists: trackGroupArtistsInclude,
          profile: { include: { avatar: true } },
          cover: true,
        },
      },
      trackArtists: true,
      audio: true,
      image: true,
    },
  });
  if (!track) return;

  const profile = await prisma.profile.findFirst({
    where: { id: track.trackGroup.profileId },
    include: {
      avatar: true,
      background: true,
      ...payeeFlagsInclude,
    },
  });

  registerTrackHydration(hydrations, track);

  if (profile) {
    registerProfileHydration(hydrations, profile);
  }
};

type TrackGroupWidgetParams = { trackGroupId: number };
const handleTrackGroupWidget: RouteHandler<TrackGroupWidgetParams> = async ({
  $,
  params: { trackGroupId },
  hydrations,
}) => {
  const trackGroup = await prisma.trackGroup.findFirst({
    where: {
      id: trackGroupId,
      ...whereForVisibleTrackGroup(),
      ...trackGroupPublishedObject(),
    },
    include: {
      trackGroupArtists: trackGroupArtistsInclude,
      tracks: {
        where: { deletedAt: null, audio: { uploadState: "SUCCESS" } },
        include: { audio: true, trackArtists: true, license: true },
        orderBy: { order: "asc" },
      },
      profile: {
        include: {
          avatar: true,
          ...payeeFlagsInclude,
        },
      },
      paymentToUser: { select: paymentFlagsSelect },
      cover: true,
      tags: { include: { tag: true } },
      fundraiser: true,
    },
  });
  if (!trackGroup) return;

  const profile = await prisma.profile.findFirst({
    where: { id: trackGroup.profileId },
    include: {
      avatar: true,
      background: true,
      ...payeeFlagsInclude,
    },
  });
  registerTrackGroupHydration(hydrations, trackGroup);

  if (profile) {
    appendHydrationScript($, "__MIRLO_ARTIST__", profile.id, {
      artist: serializeProfile(profile),
    });
  }
};

const withProfilePageFallback =
  <T extends ProfileParams>(
    capabilities: ProfileCapability[],
    handler: RouteHandler<T>
  ): RouteHandler<T> =>
  async (context) => {
    const profileId = await findProfileIdForURLSlug(context.params.profileSlug);
    if (!profileId) {
      return handler(context);
    }
    const profile = await prisma.profile.findFirst({
      where: { id: profileId },
      select: { type: true },
    });
    if (
      profile &&
      !capabilities.some((capability) =>
        profileTypeHasCapability(profile.type, capability)
      )
    ) {
      return handleProfile({
        ...context,
        params: { profileSlug: context.params.profileSlug },
      });
    }
    return handler(context);
  };

const routeHandlers: {
  [K in MatchedRoute["type"]]: RouteHandler<Extract<MatchedRoute, { type: K }>>;
} = {
  releases: handleReleasesPage,
  auth: handleAuthPage,
  track: handleAlbum,
  album: handleAlbum,
  post: handlePost,
  "posts-index": handlePost,
  merch: withProfilePageFallback(["merch"], handleMerch),
  "merch-index": withProfilePageFallback(["merch"], handleMerch),
  fundraiser: handleFundraiser,
  support: withProfilePageFallback(["support", "tips"], handleSupport),
  "profile-releases": withProfilePageFallback(
    ["releases"],
    handleProfileReleases
  ),
  "year-grid": handleYearGrid,
  profile: handleProfile,
  "widget-track": handleTrackWidget,
  "widget-trackgroup": handleTrackGroupWidget,
};

const dispatchRoute = async (
  routeParams: MatchedRoute,
  context: Omit<RouteContext, "params" | "hydrations">
): Promise<void> => {
  const hydrations: HydrationData[] = [];
  const contextWithHydrations = { ...context, hydrations };

  const handler = routeHandlers[routeParams.type] as RouteHandler<MatchedRoute>;
  await handler({ ...contextWithHydrations, params: routeParams });

  // Apply all registered hydrations
  hydrations.forEach((hydration) => {
    appendHydrationScript(
      contextWithHydrations.$,
      hydration.scriptId,
      hydration.objectId,
      hydration.data,
      hydration.artistId
    );
  });
};

export type ParseIndexOptions = { activityPubAlternate?: boolean };

// Discord treats pages with an activity+json alternate as Mastodon
// statuses and drops the og:image preview
export const parseIndexOptionsFor = (userAgent = ""): ParseIndexOptions => ({
  activityPubAlternate: !/Discordbot/i.test(userAgent),
});

export const analyzePathAndGenerateHTML = async (
  pathname: string,
  $: cheerio.CheerioAPI,
  req?: Request,
  { activityPubAlternate = true }: ParseIndexOptions = {}
) => {
  const segments = splitPathIntoSegments(pathname);
  const settings = await getSiteSettings();
  const instanceName = resolveInstanceName(settings);
  $("title").text(instanceName);
  try {
    const client = await getClient();
    const defaultImageUrl = instanceShareImageUrl(settings, client);
    // Inject logged-in user state so the client doesn't need to wait for /auth/profile
    if (req?.user) {
      const user = await prisma.user.findFirst({
        where: { email: (req.user as { email: string }).email },
        select: userSelect,
      });
      if (user) {
        appendHydrationScript($, "__MIRLO_AUTH__", user.id, {
          user: await serializeLoggedInUser(user),
        });
      }
    }

    // Try to fetch avatar if artist exists
    let avatarUrl: string | undefined;
    const profile = await prisma.profile.findFirst({
      where: { urlSlug: segments[0], ...whereForVisibleProfile() },
      include: {
        avatar: true,
        background: true,
        trackGroups: {
          where: whereForPublishedTrackGroups(),
          include: { cover: true },
          take: 1,
          orderBy: { orderIndex: "asc" },
        },
      },
    });
    if (profile) {
      avatarUrl = resolveProfileImageUrl(profile);
      appendRelMeLinks($, profile.linksJson);
    }

    // Match against route patterns using shared matcher
    const routeParams = matchRoutePattern(segments);
    if (routeParams) {
      await dispatchRoute(routeParams, {
        $,
        client,
        instanceName,
        defaultImageUrl,
        avatarUrl,
        req,
      });
    } else {
      // No matching route - use default
      await handleDefault({
        $,
        client,
        instanceName,
        defaultImageUrl,
        hydrations: [],
        params: {},
      });
    }

    const activityPubUrl = activityPubAlternate
      ? await findActivityPubAlternate(pathname)
      : null;
    if (activityPubUrl) {
      $("head").append(
        $("<link>").attr({
          rel: "alternate",
          type: "application/activity+json",
          href: activityPubUrl,
        })
      );
    }
  } catch (error) {
    logger.error("Error in analyzePathAndGenerateHTML:", error);
    // Silently fail - don't crash page rendering
  }

  const instanceSettings = serializeInstanceSettings(
    settings,
    getAvailableLanguages()
  );
  appendHydrationScript($, "__MIRLO_INSTANCE__", "instance", instanceSettings);

  const icon =
    instanceSettings.favicon ??
    instanceSettings.mobileLogo ??
    instanceSettings.logo;
  if (icon) {
    $('link[rel="icon"], link[rel="apple-touch-icon"]').remove();
    $("head").append($("<link>").attr({ rel: "icon", href: icon.url }));
  }

  $("title").after(`
    <style>
    html {
      --mi-instance-button-color: ${instanceSettings.colors.button};
      --mi-instance-button-text-color: ${instanceSettings.colors.buttonText};
      --mi-instance-background-color: ${instanceSettings.colors.background};
      --mi-instance-text-color: ${instanceSettings.colors.text};
      --mi-instance-show-hero-on-home: ${instanceSettings.showHeroOnHome ? "flex" : "none"};
      ${instanceFontVariables(instanceSettings.fonts)}
    }
    </style>
  `);
  appendInstanceFontFaces($, instanceSettings.fonts);

  return $;
};

const isDev = process.env.NODE_ENV === "development";

let cachedIndexHtml: string | undefined;

export const readIndexHtml = () => {
  if (cachedIndexHtml !== undefined && !isDev) {
    return cachedIndexHtml;
  }

  const fileLocation = path.join(
    __dirname,
    "..",
    "client",
    "dist",
    "index.html" // We fetch the index.html file
  );

  try {
    cachedIndexHtml = fs.readFileSync(fileLocation, "utf-8");
  } catch {
    return undefined;
  }
  return cachedIndexHtml;
};

/**
 * FIXME: make this function a little more sane. Also write tests for it.
 * @param pathname
 * @returns
 */
const parseIndex = async (
  pathname: string,
  req?: Request,
  options?: ParseIndexOptions
) => {
  const indexHtml = readIndexHtml();
  if (indexHtml === undefined) {
    return "<html>No built client</html>";
  }
  const $ = cheerio.load(indexHtml);
  await analyzePathAndGenerateHTML(pathname, $, req, options);
  return $.html();
};

export default parseIndex;
