import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";

import { assertLoggedIn } from "../../../../../auth/getLoggedInUser";
import {
  profileBelongsToLoggedInUser,
  canUserPublish,
  requireProfileCapability,
  userAuthenticated,
  userOrAppAuthenticated,
} from "../../../../../auth/passport";
import { serializePost } from "../../../../../serializers/post";
import { AppError } from "../../../../../utils/error";
import { importRecordData } from "../../../../../utils/importRecord";
import { findFreePostSlug, postTierIds } from "../../../../../utils/post";
import {
  postImagesForContent,
  preparePostContent,
} from "../../../../../utils/postContent";

type ImportedPostBody = {
  importOrigin?: unknown;
  urlSlug?: unknown;
  alreadyPublished?: unknown;
  publishedAt?: unknown;
  postSubscriptionTierIds?: unknown;
};

const isInThePast = (publishedAt: unknown) =>
  new Date(typeof publishedAt === "string" ? publishedAt : Date.now()) <=
  new Date();

const importedPostData = async (body: ImportedPostBody, profileId: number) => {
  const imported = importRecordData(body.importOrigin);
  if (!imported) {
    return null;
  }
  if (
    body.alreadyPublished !== undefined &&
    typeof body.alreadyPublished !== "boolean"
  ) {
    throw new AppError({
      httpCode: 400,
      description: "alreadyPublished must be a boolean",
    });
  }
  const urlSlug = typeof body.urlSlug === "string" ? body.urlSlug.trim() : "";
  const tierIds =
    (await postTierIds(body.postSubscriptionTierIds, profileId)) ?? [];
  return {
    importedPost: { create: imported },
    postSubscriptionTiers: {
      create: tierIds.map((id) => ({ profileSubscriptionTierId: id })),
    },
    ...(urlSlug ? { urlSlug: await findFreePostSlug(urlSlug, profileId) } : {}),
    ...(body.alreadyPublished && isInThePast(body.publishedAt)
      ? { hasAnnounceEmailBeenSent: true }
      : {}),
  };
};

const mostRecentPostFor = (profileId: number, isImport: boolean) =>
  isImport
    ? null
    : prisma.post.findFirst({
        where: { profileId, deletedAt: null, isDraft: false },
        orderBy: { publishedAt: "desc" },
        select: {
          minimumSubscriptionTierId: true,
          shouldSendEmail: true,
          isPublic: true,
          postSubscriptionTiers: {
            where: { profileSubscriptionTier: { deletedAt: null } },
            select: { profileSubscriptionTierId: true },
          },
        },
      });

export default function () {
  const operations = {
    GET: [userAuthenticated, profileBelongsToLoggedInUser, GET],
    POST: [
      userOrAppAuthenticated,
      profileBelongsToLoggedInUser,
      requireProfileCapability("posts"),
      canUserPublish,
      POST,
    ],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    const { artistId } = req.params;
    const {
      skip = 0,
      take = 10,
      isDraft,
      isScheduled,
    } = req.query as {
      skip?: string;
      take?: string;
      isDraft?: string;
      isScheduled?: string;
    };

    try {
      const where = {
        profileId: Number(artistId),
        ...(isDraft !== undefined ? { isDraft: isDraft === "true" } : {}),
        ...(isScheduled === "true"
          ? { publishedAt: { gt: new Date() } }
          : isScheduled === "false"
            ? { publishedAt: { lte: new Date() } }
            : {}),
      };

      const [posts, total] = await Promise.all([
        prisma.post.findMany({
          where,
          orderBy: { publishedAt: "desc" },
          include: {
            featuredImage: true,
            images: postImagesForContent,
            postSubscriptionTiers: true,
          },
          skip: Number(skip),
          take: Number(take),
        }),
        prisma.post.count({ where }),
      ]);

      res.json({
        results: posts.map((post) =>
          serializePost(post, undefined, undefined, true)
        ),
        total,
      });
    } catch (e) {
      next(e);
    }
  }

  async function POST(req: Request, res: Response, next: NextFunction) {
    const { artistId } = req.params;
    const {
      title,
      content,
      isPublic,
      publishedAt,
      minimumSubscriptionTierId,
      shouldSendEmail,
    } = req.body as unknown as {
      title: string;
      content: string;
      isPublic: boolean;
      minimumSubscriptionTierId: number;
      publishedAt: string;
      shouldSendEmail: boolean;
    };

    assertLoggedIn(req);

    try {
      const artist = await prisma.profile.findFirst({
        where: { id: Number(artistId) },
        select: { id: true },
      });

      if (!artist) {
        throw new AppError({ description: "Artist not found", httpCode: 404 });
      }

      const importedPost = await importedPostData(req.body, artist.id);

      const mostRecentPost = await mostRecentPostFor(artist.id, !!importedPost);

      const resolvedTierId =
        minimumSubscriptionTierId ?? mostRecentPost?.minimumSubscriptionTierId;
      const resolvedShouldSendEmail =
        shouldSendEmail ?? mostRecentPost?.shouldSendEmail ?? true;

      let validTier;
      if (resolvedTierId) {
        validTier = await prisma.profileSubscriptionTier.findFirst({
          where: { profileId: Number(artistId), id: resolvedTierId },
        });
      } else {
        validTier = await prisma.profileSubscriptionTier.findFirst({
          where: { profileId: Number(artistId), isDefaultTier: true },
        });
        if (!validTier) {
          await prisma.profileSubscriptionTier.create({
            data: {
              name: "follow",
              description: "follow an artist",
              minAmount: 0,
              isDefaultTier: true,
              profileId: artist.id,
            },
          });
          validTier = await prisma.profileSubscriptionTier.findFirst({
            where: { profileId: Number(artistId), isDefaultTier: true },
          });
        }
      }

      if (validTier) {
        const result = await prisma.post.create({
          data: {
            title,
            content:
              typeof content === "string"
                ? await preparePostContent(content)
                : content,
            isPublic: isPublic ?? mostRecentPost?.isPublic,
            publishedAt,
            shouldSendEmail: resolvedShouldSendEmail,
            profile: { connect: { id: Number(artistId) } },
            minimumSubscriptionTier: { connect: { id: validTier.id } },
            postSubscriptionTiers: {
              create: mostRecentPost?.postSubscriptionTiers ?? [],
            },
            ...importedPost,
          },
          include: {
            images: postImagesForContent,
            postSubscriptionTiers: true,
          },
        });
        res.json({
          result: serializePost(result, undefined, undefined, true),
        });
      } else {
        throw new AppError({
          description: "That tier doesn't belong to the current artist",
          httpCode: 400,
        });
      }
    } catch (e) {
      next(e);
    }
  }

  POST.apiDoc = {
    summary: "Creates a post belonging to an artist",
    parameters: [
      {
        in: "path",
        name: "artistId",
        required: true,
        type: "string",
      },
      {
        in: "body",
        name: "post",
        description:
          "Also accepts importOrigin, the identifier of the post in the archive it is imported from. An import does not copy the audience or settings of the latest post: it also reads urlSlug (a free one is picked when it is taken), postSubscriptionTierIds, and alreadyPublished, which marks a post dated in the past as already announced so it never notifies anyone.",
        schema: {
          $ref: "#/definitions/Post",
        },
      },
    ],
    responses: {
      200: {
        description: "Created post",
        schema: {
          $ref: "#/definitions/Post",
        },
      },
      default: {
        description: "An error occurred",
        schema: {
          additionalProperties: true,
        },
      },
    },
  };

  return operations;
}
