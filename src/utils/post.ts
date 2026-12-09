import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";
import { uniq } from "lodash";
import showdown from "showdown";

import { whereForAllProfilesUserCanEdit } from "./artist";
import { AppError } from "./error";
import { generateUniqueSlug } from "./generateSlug";

const converter = new showdown.Converter({ headerLevelStart: 2 });

export const markdownAsHtml = (content?: string | null) => {
  const text = content ?? "";
  const html = converter.makeHtml(text);
  return html;
};

export const isPostSlugTaken = async (
  urlSlug: string,
  profileId: number,
  exceptPostId?: number
) =>
  !!(await prisma.post.findFirst({
    where: {
      profileId,
      urlSlug: { equals: urlSlug, mode: "insensitive" },
      ...(exceptPostId ? { id: { not: exceptPostId } } : {}),
    },
    select: { id: true },
  }));

export const postTierIds = async (ids: unknown, profileId?: number) => {
  if (!Array.isArray(ids)) {
    return undefined;
  }
  const tierIds = uniq(ids.map(Number)).filter((id) => Number.isFinite(id));
  if (profileId && tierIds.length > 0) {
    const validTiers = await prisma.profileSubscriptionTier.findMany({
      where: { profileId, id: { in: tierIds } },
      select: { id: true },
    });
    if (validTiers.length !== tierIds.length) {
      throw new AppError({
        httpCode: 400,
        description:
          "One of those subscription tiers isn't associated with the artist",
      });
    }
  }
  return tierIds;
};

export const findFreePostSlug = (urlSlug: string, profileId: number) =>
  generateUniqueSlug(urlSlug, "post", (candidate) =>
    isPostSlugTaken(candidate, profileId)
  );

export const doesPostBelongToUser = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const { postId } = req.params;
  const loggedInUser = req.user;
  try {
    if (postId && loggedInUser) {
      if (loggedInUser.isAdmin) {
        const post = await prisma.post.findFirst({
          where: {
            id: Number(postId),
            deletedAt: null,
          },
          select: {
            id: true,
          },
        });
        if (post) {
          return next();
        }
      }

      const post = await prisma.post.findFirst({
        where: {
          id: Number(postId),
          profile: whereForAllProfilesUserCanEdit(Number(loggedInUser.id)),
          deletedAt: null,
        },
        select: {
          id: true,
        },
      });
      if (post) {
        return next();
      } else {
        const e = new AppError({
          httpCode: 401,
          description: "Post must belong to user",
        });
        next(e);
      }
    } else {
      const e = new AppError({
        httpCode: 400,
        description: "Invalid request",
      });
      next(e);
    }
  } catch (e) {
    next(e);
  }
};
