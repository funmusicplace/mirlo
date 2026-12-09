import { NextFunction, Request, Response } from "express";

import logger from "../../../logger";
import {
  fetchProfileMetadata,
  fetchAlbumMetadata,
  fetchPostMetadata,
  fetchMerchMetadata,
  fetchFundraiserMetadata,
} from "../../../parseIndex/metadata";
import {
  MatchedRoute,
  matchRoute,
  splitPathIntoSegments,
} from "../../../parseIndex/routeMatcher";
import { AppError } from "../../../utils/error";
import { getClient } from "../../../utils/getClient";
import {
  storedImageFileUrl,
  storedImageVariantUrl,
} from "../../../utils/images";
import { merchImageUrl } from "../../../utils/merch";
import {
  releaseArtistText,
  trackArtistTextForRelease,
} from "../../../utils/releaseArtists";
import { getInstanceName } from "../../../utils/settings";

interface oEmbedResponse {
  type: "rich" | "photo" | "link";
  html?: string;
  width: number;
  height: number;
  title: string;
  author_name: string;
  author_url?: string;
  thumbnail_url?: string;
  thumbnail_width?: number;
  thumbnail_height?: number;
  cache_age?: number;
}

type RouteOf<T extends MatchedRoute["type"]> = Extract<
  MatchedRoute,
  { type: T }
>;

const getFallbackAuthorName = async () => `${await getInstanceName()} Artist`;

const albumOEmbed = async (
  { profileSlug, albumSlug }: RouteOf<"album">,
  appUrl: string
): Promise<oEmbedResponse | null> => {
  if (!profileSlug || !albumSlug) {
    return null;
  }
  const album = await fetchAlbumMetadata(profileSlug, albumSlug);
  if (!album) {
    return null;
  }
  const artistName = releaseArtistText(album.trackGroupArtists, album.profile);
  return {
    type: "rich",
    html: `<iframe src="${appUrl}/widget/trackGroup/${album.id}?variant=card" width="560" height="315" frameborder="0" allow="autoplay"></iframe>`,
    width: 560,
    height: 315,
    title: `${album.title} by ${artistName}`,
    author_name: artistName,
    author_url: `${appUrl}/${album.profile.urlSlug}`,
    thumbnail_url: storedImageVariantUrl(album.cover, 600),
    thumbnail_width: 300,
    thumbnail_height: 300,
    cache_age: 86400,
  };
};

const trackOEmbed = async (
  { profileSlug, albumSlug, trackId }: RouteOf<"track">,
  appUrl: string
): Promise<oEmbedResponse | null> => {
  if (!profileSlug || !albumSlug || !trackId) {
    return null;
  }
  const album = await fetchAlbumMetadata(profileSlug, albumSlug);
  const track = album?.tracks.find((t) => t.id === trackId);
  if (!album || !track) {
    return null;
  }
  const artistName = trackArtistTextForRelease(
    track.trackArtists,
    album.trackGroupArtists,
    album.profile
  );
  return {
    type: "rich",
    html: `<iframe src="${appUrl}/widget/track/${track.id}?variant=card" width="560" height="315" frameborder="0" allow="autoplay"></iframe>`,
    width: 560,
    height: 315,
    title: `${track.title} by ${artistName}`,
    author_name: artistName,
    author_url: `${appUrl}/${album.profile.urlSlug}`,
    thumbnail_url: storedImageVariantUrl(track.image ?? album.cover, 600),
    thumbnail_width: 300,
    thumbnail_height: 300,
    cache_age: 86400,
  };
};

const postOEmbed = async (
  route: RouteOf<"post">,
  appUrl: string
): Promise<oEmbedResponse | null> => {
  if (!route.profileSlug) {
    return null;
  }
  const post = await fetchPostMetadata(
    route.profileSlug,
    route.postSlug !== undefined
      ? { slug: route.postSlug }
      : { id: route.postId }
  );
  if (!post) {
    return null;
  }
  return {
    type: "rich",
    html: `<a href="${appUrl}/${post.profile?.urlSlug}/posts/${post.urlSlug ?? post.id}">${post.title}</a>`,
    width: 400,
    height: 300,
    title: post.title,
    author_name: post.profile?.name || (await getFallbackAuthorName()),
    author_url: `${appUrl}/${post.profile?.urlSlug}`,
    thumbnail_url: post.featuredImage
      ? storedImageFileUrl(post.featuredImage)
      : undefined,
    thumbnail_width: 400,
    thumbnail_height: 300,
    cache_age: 86400,
  };
};

const fetchMerchByIdOrSlug = async (profileSlug: string, merchId: string) => {
  try {
    return await fetchMerchMetadata(profileSlug, { id: merchId });
  } catch {
    // ID format invalid (not a UUID), try by slug
    return await fetchMerchMetadata(profileSlug, { slug: merchId });
  }
};

const merchOEmbed = async (
  { profileSlug, merchId }: RouteOf<"merch">,
  appUrl: string
): Promise<oEmbedResponse | null> => {
  if (!profileSlug || !merchId) {
    return null;
  }
  const merch = await fetchMerchByIdOrSlug(profileSlug, merchId);
  if (!merch) {
    return null;
  }
  return {
    type: "rich",
    html: `<a href="${appUrl}/${merch.profile?.urlSlug}/merch/${merch.id}">${merch.title}</a>`,
    width: 400,
    height: 300,
    title: merch.title,
    author_name: merch.profile?.name || (await getFallbackAuthorName()),
    author_url: `${appUrl}/${merch.profile?.urlSlug}`,
    thumbnail_url: merchImageUrl(merch.images?.[0], 600),
    thumbnail_width: 300,
    thumbnail_height: 300,
    cache_age: 86400,
  };
};

const fundraiserOEmbed = async (
  { profileSlug, fundraiserSlug }: RouteOf<"fundraiser">,
  appUrl: string
): Promise<oEmbedResponse | null> => {
  const fundraiser = await fetchFundraiserMetadata(profileSlug, fundraiserSlug);
  if (!fundraiser) {
    return null;
  }
  return {
    type: "link",
    width: 400,
    height: 300,
    title: fundraiser.name,
    author_name: fundraiser.profile.name || (await getFallbackAuthorName()),
    author_url: `${appUrl}/${fundraiser.profile.urlSlug}`,
    thumbnail_url: storedImageVariantUrl(fundraiser.images[0]?.image, 600),
    thumbnail_width: 600,
    thumbnail_height: 338,
    cache_age: 86400,
  };
};

const profileOEmbed = async (
  { profileSlug }: RouteOf<"profile">,
  appUrl: string
): Promise<oEmbedResponse | null> => {
  if (!profileSlug) {
    return null;
  }
  const profile = await fetchProfileMetadata(profileSlug);
  if (!profile) {
    return null;
  }
  const profileName = profile.name || (await getFallbackAuthorName());
  return {
    type: "link",
    width: 400,
    height: 300,
    title: profileName,
    author_name: profileName,
    author_url: `${appUrl}/${profile.urlSlug}`,
    thumbnail_url: storedImageVariantUrl(profile.avatar, 600),
    thumbnail_width: 300,
    thumbnail_height: 300,
    cache_age: 86400,
  };
};

const buildOEmbed = (route: MatchedRoute, appUrl: string) => {
  switch (route.type) {
    case "album":
      return albumOEmbed(route, appUrl);
    case "track":
      return trackOEmbed(route, appUrl);
    case "post":
      return postOEmbed(route, appUrl);
    case "merch":
      return merchOEmbed(route, appUrl);
    case "fundraiser":
      return fundraiserOEmbed(route, appUrl);
    case "profile":
      return profileOEmbed(route, appUrl);
    default:
      return null;
  }
};

const logOEmbedError = (req: Request, error: unknown) => {
  const log = req.logger ?? logger;
  if (!(error instanceof AppError)) {
    log.error("Error in oEmbed endpoint:", error);
    return;
  }
  const message = `oEmbed request failed: ${error.description}`;
  const context = {
    path: req.path,
    url: req.query?.url,
    httpCode: error.httpCode,
  };
  if (error.httpCode === 404) {
    log.info(message, context);
  } else if (error.httpCode >= 400 && error.httpCode < 500) {
    log.warn(message, context);
  } else {
    log.error(message, context);
  }
};

export default function () {
  const operations = {
    GET: [GET],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    const { url: urlParam, format = "json" } = req.query as {
      url: string | string[];
      format?: string | string[];
    };

    // Handle url parameter that may come as array (when sent multiple times)
    const url = Array.isArray(urlParam) ? urlParam[0] : urlParam;
    const formatStr = Array.isArray(format) ? format[0] : format;

    try {
      if (formatStr !== "json") {
        throw new AppError({
          httpCode: 400,
          description: "We only support json oEmbed requests for now",
        });
      }

      if (!url) {
        throw new AppError({
          httpCode: 400,
          description: "URL parameter is required",
        });
      }

      const client = await getClient();
      const urlObj = new URL(url, client.applicationUrl);
      const routeParams = matchRoute(splitPathIntoSegments(urlObj.pathname));
      const oembedData = routeParams
        ? await buildOEmbed(routeParams, client.applicationUrl)
        : null;

      if (!oembedData) {
        throw new AppError({
          httpCode: 404,
          description: "Content not found",
        });
      }

      // Setting a cache-control header lets us serve this via Cloudflare
      res.setHeader(
        "Cache-Control",
        "public, max-age=86400, stale-while-revalidate=604800"
      );
      res.json(oembedData);
    } catch (error) {
      logOEmbedError(req, error);
      next(error);
    }
  }

  GET.apiDoc = {
    summary: "oEmbed endpoint for Mirlo content",
    description:
      "Provides oEmbed responses for embeddable Mirlo content (albums, posts, merch, and artist profiles)",
    parameters: [
      {
        in: "query",
        name: "url",
        required: true,
        type: "string",
        collectionFormat: "multi",
        description: "The Mirlo URL to get embedding information for",
      },
      {
        in: "query",
        name: "format",
        type: "string",
        enum: ["json"],
        default: "json",
        collectionFormat: "multi",
        description: "The required response format (json only)",
      },
    ],
    responses: {
      200: {
        description: "oEmbed response",
        schema: {
          type: "object",
          properties: {
            type: { type: "string", enum: ["rich", "photo", "link"] },
            html: { type: "string" },
            width: { type: "integer" },
            height: { type: "integer" },
            title: { type: "string" },
            author_name: { type: "string" },
            author_url: { type: "string" },
            thumbnail_url: { type: "string" },
            cache_age: { type: "integer" },
          },
        },
      },
      400: { description: "Invalid parameters" },
      404: { description: "Content not found" },
    },
  };

  return operations;
}
