import prisma from "@mirlo/prisma";

import { matchRoute, splitPathIntoSegments } from "../parseIndex/routeMatcher";
import { whereForVisibleProfile } from "../utils/artist";
import { trackGroupPublishedObject } from "../utils/trackGroup";

import { apActorUrl } from "./utils";

export const findActivityPubAlternate = async (
  pathname: string
): Promise<string | null> => {
  const route = matchRoute(splitPathIntoSegments(pathname));
  if (!route || !("profileSlug" in route)) return null;

  const artistSlug = route.profileSlug;

  const profileWhere = {
    urlSlug: artistSlug,
    activityPub: true,
    ...whereForVisibleProfile(),
  };

  switch (route.type) {
    case "profile": {
      const artist = await prisma.profile.findFirst({
        where: profileWhere,
        select: { id: true, apIdentifier: true },
      });
      return artist ? apActorUrl(artist) : null;
    }
    case "post": {
      const post = await prisma.post.findFirst({
        where: {
          ...(route.postId
            ? { id: route.postId as number }
            : {
                urlSlug: {
                  equals: route.postSlug as string,
                  mode: "insensitive" as const,
                },
              }),
          isDraft: false,
          isPublic: true,
          publishedAt: { lte: new Date() },
          profile: profileWhere,
        },
        select: {
          id: true,
          profile: { select: { id: true, apIdentifier: true } },
        },
      });
      return post?.profile
        ? `${apActorUrl(post.profile)}/posts/${post.id}`
        : null;
    }
    case "album": {
      const trackGroup = await prisma.trackGroup.findFirst({
        where: {
          urlSlug: route.albumSlug as string,
          ...trackGroupPublishedObject(),
          adminEnabled: true,
          profile: profileWhere,
        },
        select: {
          id: true,
          profile: { select: { id: true, apIdentifier: true } },
        },
      });
      return trackGroup
        ? `${apActorUrl(trackGroup.profile)}/releases/${trackGroup.id}`
        : null;
    }
    default:
      return null;
  }
};
