import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";

import { assertLoggedIn } from "../../../../../auth/getLoggedInUser";
import {
  profileBelongsToLoggedInUser,
  userAuthenticated,
  userOrAppAuthenticated,
} from "../../../../../auth/passport";
import { serializePost } from "../../../../../serializers/post";
import { AppError } from "../../../../../utils/error";
import {
  postImagesForContent,
  preparePostContent,
} from "../../../../../utils/postContent";

export default function () {
  const operations = {
    GET: [userAuthenticated, profileBelongsToLoggedInUser, GET],
    POST: [userOrAppAuthenticated, profileBelongsToLoggedInUser, POST],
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

      const mostRecentPost = await prisma.post.findFirst({
        where: { profileId: Number(artistId), deletedAt: null, isDraft: false },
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

  return operations;
}
