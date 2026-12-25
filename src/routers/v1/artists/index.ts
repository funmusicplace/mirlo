import prisma from "@mirlo/prisma";
import { Prisma } from "@mirlo/prisma/client";
import { NextFunction, Request, Response } from "express";

import { serializeProfile } from "../../../serializers/artist";
import { trackGroupArtistsInclude } from "../../../utils/releaseArtists";
import { turnItemsIntoRSS } from "../../../utils/rss";
import { getInstanceName } from "../../../utils/settings";
import { whereForPublishedTrackGroups } from "../../../utils/trackGroup";

const profileTypeFilter = (
  isLabel: unknown
): Prisma.ProfileWhereInput["type"] => {
  if (isLabel === undefined) {
    return { not: "LISTENER" };
  }
  return isLabel === "true" ? "LABEL" : "ARTIST";
};

const offeringFilter = ({
  hasSubscriptions,
  hasFundraiser,
}: Request["query"]): Prisma.ProfileWhereInput => ({
  ...(hasSubscriptions === "true" && {
    subscriptionTiers: {
      some: { isDefaultTier: false, hiddenAt: null, deletedAt: null },
    },
  }),
  ...(hasFundraiser === "true" && {
    fundraisers: {
      some: { isPublic: true, status: "ACTIVE", deletedAt: null },
    },
  }),
});

export default function () {
  const operations = {
    GET,
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    const { format } = req.query;

    const {
      skip: skipQuery,
      take = format === "rss" ? 50 : 10,
      name,
      orderBy,
      isLabel,
      locationSlug,
      includeUnpublished,
    } = req.query;

    try {
      const isLabelListing = isLabel === "true";
      const where: Prisma.ProfileWhereInput = {
        type: profileTypeFilter(isLabel),
        ...offeringFilter(req.query),
      };
      // When listing labels, hide any whose owner has turned off
      // Label/Collective mode (#1804).
      if (isLabelListing) {
        where.user = { isLabelAccount: true, deletedAt: null };
      }
      if (!includeUnpublished) {
        if (isLabelListing) {
          where.OR = [
            {
              trackGroups: {
                some: whereForPublishedTrackGroups(),
              },
            },
            {
              user: {
                artistLabels: {
                  some: {
                    artist: {
                      trackGroups: {
                        some: whereForPublishedTrackGroups(),
                      },
                    },
                  },
                },
              },
            },
            {
              user: {
                profiles: {
                  some: {
                    trackGroups: {
                      some: whereForPublishedTrackGroups(),
                    },
                  },
                },
              },
            },
          ];
        } else {
          where.trackGroups = {
            some: whereForPublishedTrackGroups(),
          };
        }
      }

      if (name && typeof name === "string") {
        where.name = { contains: name, mode: "insensitive" };
      }

      if (locationSlug && typeof locationSlug === "string") {
        where.profileLocationTags = {
          some: {
            locationTag: {
              slug: { endsWith: locationSlug },
            },
          },
        };
      }

      const count = await prisma.profile.count({
        where,
      });

      const orderByClause: Prisma.ProfileOrderByWithRelationInput = {};

      if (orderBy && typeof orderBy === "string") {
        if (orderBy === "name") {
          orderByClause.name = "asc";
        } else if (orderBy === "createdAt") {
          orderByClause.createdAt = "desc";
        }
      }

      const profiles = await prisma.profile.findMany({
        where,
        skip: skipQuery ? Number(skipQuery) : undefined,
        take: take ? Number(take) : undefined,
        orderBy: orderByClause,
        include: {
          trackGroups: {
            where: whereForPublishedTrackGroups(),
            include: {
              cover: true,
              trackGroupArtists: trackGroupArtistsInclude,
            },
            orderBy: { orderIndex: "asc" },
          },
          avatar: true,
          background: true,
          profileLocationTags: {
            include: {
              locationTag: true,
            },
          },
          user: {
            select: {
              currency: true,
              artistLabels: {
                where: {
                  isLabelApproved: true,
                  isArtistApproved: true,
                  artist: { deletedAt: null },
                },
                orderBy: [{ orderIndex: { sort: "asc", nulls: "last" } }],
                include: {
                  artist: {
                    include: {
                      trackGroups: {
                        where: whereForPublishedTrackGroups(),
                        include: {
                          cover: true,
                          trackGroupArtists: trackGroupArtistsInclude,
                        },
                        take: 4,
                        orderBy: { orderIndex: "asc" },
                      },
                    },
                  },
                },
              },
            },
          },
          artistLabels: {
            include: {
              artist: {
                include: {
                  trackGroups: {
                    where: whereForPublishedTrackGroups(),
                    include: {
                      cover: true,
                    },
                    take: 4,
                    orderBy: { orderIndex: "asc" },
                  },
                },
              },
            },
          },
        },
      });

      if (format === "rss") {
        const instanceName = await getInstanceName();
        const feed = await turnItemsIntoRSS(
          {
            name: `All ${instanceName} Artists`,
            apiEndpoint: "artists",
            clientUrl: "/artists",
            instanceName,
          },
          profiles.map((profile) =>
            serializeProfile(profile)
          ) as unknown as Parameters<typeof turnItemsIntoRSS>[1]
        );
        res.set("Content-Type", "application/rss+xml");
        res.send(feed.xml());
      } else {
        res.json({
          results: profiles.map((profile) => serializeProfile(profile)),
          total: count,
        });
      }
    } catch (e) {
      next(e);
    }
  }

  GET.apiDoc = {
    summary: "Returns all artists",
    responses: {
      200: {
        description: "A list of artists",
        schema: {
          type: "array",
          items: {
            $ref: "#/definitions/Artist",
          },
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
