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

export default function () {
  const operations = {
    GET: [GET],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    const log = req.logger ?? logger;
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
      const getFallbackAuthorName = async () =>
        `${await getInstanceName()} Artist`;
      let oembedData: oEmbedResponse | null = null;

      // Parse URL and extract path
      const urlObj = new URL(url, client.applicationUrl);
      const pathSegments = splitPathIntoSegments(urlObj.pathname);

      // Match against shared route patterns
      const routeParams = matchRoute(pathSegments);

      if (!routeParams) {
        throw new AppError({
          httpCode: 404,
          description: "Content not found",
        });
      }

      if (routeParams.type === "album") {
        // Album detail
        const { profileSlug, albumSlug } = routeParams;
        if (profileSlug && albumSlug) {
          const album = await fetchAlbumMetadata(profileSlug, albumSlug);
          if (album) {
            const coverUrl = storedImageVariantUrl(album.cover, 600);
            const releaseDate =
              album.releaseDate?.toISOString().split("T")[0] || "";
            oembedData = {
              type: "rich",
              html: `<iframe src="${client.applicationUrl}/widget/trackGroup/${album.id}?variant=card" width="560" height="315" frameborder="0" allow="autoplay"></iframe>`,
              width: 560,
              height: 315,
              title: `${album.title} by ${releaseArtistText(album.trackGroupArtists, album.profile)}`,
              author_name: releaseArtistText(
                album.trackGroupArtists,
                album.profile
              ),
              author_url: `${client.applicationUrl}/${album.profile.urlSlug}`,
              thumbnail_url: coverUrl,
              thumbnail_width: 300,
              thumbnail_height: 300,
              cache_age: 86400,
            };
          }
        }
      } else if (routeParams.type === "track") {
        // Track detail
        const { profileSlug, albumSlug, trackId } = routeParams;
        if (profileSlug && albumSlug && trackId) {
          const album = await fetchAlbumMetadata(profileSlug, albumSlug);
          if (album) {
            const track = album.tracks.find((t) => t.id === trackId);
            if (track) {
              const coverUrl = storedImageVariantUrl(
                track.image ?? album.cover,
                600
              );
              oembedData = {
                type: "rich",
                html: `<iframe src="${client.applicationUrl}/widget/track/${track.id}?variant=card" width="560" height="315" frameborder="0" allow="autoplay"></iframe>`,
                width: 560,
                height: 315,
                title: `${track.title} by ${trackArtistTextForRelease(track.trackArtists, album.trackGroupArtists, album.profile)}`,
                author_name: trackArtistTextForRelease(
                  track.trackArtists,
                  album.trackGroupArtists,
                  album.profile
                ),
                author_url: `${client.applicationUrl}/${album.profile.urlSlug}`,
                thumbnail_url: coverUrl,
                thumbnail_width: 300,
                thumbnail_height: 300,
                cache_age: 86400,
              };
            }
          }
        }
      } else if (routeParams.type === "post") {
        // Post detail
        const { profileSlug, postId, postSlug } = routeParams;

        if (profileSlug) {
          const post = postId
            ? await fetchPostMetadata(profileSlug, { id: postId })
            : postSlug
              ? await fetchPostMetadata(profileSlug, { slug: postSlug })
              : null;

          if (post) {
            let imageUrl = post.featuredImage
              ? storedImageFileUrl(post.featuredImage)
              : undefined;

            oembedData = {
              type: "rich",
              html: `<a href="${client.applicationUrl}/${post.profile?.urlSlug}/posts/${post.id}">${post.title}</a>`,
              width: 400,
              height: 300,
              title: post.title,
              author_name:
                post.profile?.name || (await getFallbackAuthorName()),
              author_url: `${client.applicationUrl}/${post.profile?.urlSlug}`,
              thumbnail_url: imageUrl,
              thumbnail_width: 400,
              thumbnail_height: 300,
              cache_age: 86400,
            };
          }
        }
      } else if (routeParams.type === "merch") {
        // Merch detail
        const { profileSlug, merchId } = routeParams;

        if (profileSlug && merchId) {
          // Try to fetch by ID first, then by slug if it fails
          let merch = null;
          try {
            merch = await fetchMerchMetadata(profileSlug, { id: merchId });
          } catch {
            // ID format invalid (not a UUID), try by slug
            merch = await fetchMerchMetadata(profileSlug, { slug: merchId });
          }

          if (merch) {
            const coverUrl = merchImageUrl(merch.images?.[0], 600);
            oembedData = {
              type: "rich",
              html: `<a href="${client.applicationUrl}/${merch.profile?.urlSlug}/merch/${merch.id}">${merch.title}</a>`,
              width: 400,
              height: 300,
              title: merch.title,
              author_name:
                merch.profile?.name || (await getFallbackAuthorName()),
              author_url: `${client.applicationUrl}/${merch.profile?.urlSlug}`,
              thumbnail_url: coverUrl,
              thumbnail_width: 300,
              thumbnail_height: 300,
              cache_age: 86400,
            };
          }
        }
      } else if (routeParams.type === "fundraiser") {
        const fundraiser = await fetchFundraiserMetadata(
          routeParams.profileSlug,
          routeParams.fundraiserSlug
        );
        if (fundraiser) {
          oembedData = {
            type: "link",
            width: 400,
            height: 300,
            title: fundraiser.name,
            author_name:
              fundraiser.profile.name || (await getFallbackAuthorName()),
            author_url: `${client.applicationUrl}/${fundraiser.profile.urlSlug}`,
            thumbnail_url: storedImageVariantUrl(
              fundraiser.images[0]?.image,
              600
            ),
            thumbnail_width: 600,
            thumbnail_height: 338,
            cache_age: 86400,
          };
        }
      } else if (routeParams.type === "profile") {
        // Artist profile
        const { profileSlug } = routeParams;
        if (profileSlug) {
          const profile = await fetchProfileMetadata(profileSlug);
          if (profile) {
            const avatarUrl = storedImageVariantUrl(profile.avatar, 600);
            const profileName = profile.name || (await getFallbackAuthorName());
            oembedData = {
              type: "link",
              width: 400,
              height: 300,
              title: profileName,
              author_name: profileName,
              author_url: `${client.applicationUrl}/${profile.urlSlug}`,
              thumbnail_url: avatarUrl,
              thumbnail_width: 300,
              thumbnail_height: 300,
              cache_age: 86400,
            };
          }
        }
      }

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
      if (error instanceof AppError) {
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
      } else {
        log.error("Error in oEmbed endpoint:", error);
      }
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
