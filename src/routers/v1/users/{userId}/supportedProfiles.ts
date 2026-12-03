import prisma from "@mirlo/prisma";
import { NextFunction, Request, Response } from "express";
import { compact, flatMap, omit, orderBy, uniq } from "lodash";

import { assertLoggedIn } from "../../../../auth/getLoggedInUser";
import { userAuthenticated } from "../../../../auth/passport";
import { serializeProfile } from "../../../../serializers/artist";
import { processSingleTrackGroup } from "../../../../serializers/trackGroup";
import { whereForVisibleProfile } from "../../../../utils/artist";
import { AppError } from "../../../../utils/error";
import { trackGroupArtistsInclude } from "../../../../utils/releaseArtists";
import {
  findSupport,
  summarizeSupport,
} from "../../../../utils/supportedProfiles";
import { whereForPublishedTrackGroups } from "../../../../utils/trackGroup";

export default function () {
  const operations = {
    GET: [userAuthenticated, GET],
  };

  async function GET(req: Request, res: Response, next: NextFunction) {
    assertLoggedIn(req);
    try {
      const userId = Number(req.params.userId);
      if (userId !== req.user.id) {
        throw new AppError({ httpCode: 403, description: "Forbidden" });
      }
      const year =
        req.query.year === undefined ? undefined : Number(req.query.year);
      if (year !== undefined && !Number.isInteger(year)) {
        throw new AppError({
          httpCode: 400,
          description: '"year" must be an integer',
        });
      }

      const support = await findSupport(userId, year);

      const [profiles, trackGroups] = await Promise.all([
        prisma.profile.findMany({
          where: {
            ...whereForVisibleProfile(),
            id: { in: uniq(flatMap(support, "profileIds")) },
            isListenerProfile: false,
            userId: { not: userId },
          },
          include: { avatar: true },
        }),
        prisma.trackGroup.findMany({
          where: {
            ...whereForPublishedTrackGroups(),
            id: { in: compact(uniq(support.map((s) => s.trackGroupId))) },
          },
          include: {
            trackGroupArtists: trackGroupArtistsInclude,
            profile: true,
            cover: true,
          },
        }),
      ]);

      const results = orderBy(
        profiles.map((profile) => {
          const rows = support.filter((s) => s.profileIds.includes(profile.id));
          const releases = orderBy(
            trackGroups
              .filter((tg) => rows.some((r) => r.trackGroupId === tg.id))
              .map((tg) => ({
                trackGroup: processSingleTrackGroup(tg),
                ...summarizeSupport(
                  rows.filter((r) => r.trackGroupId === tg.id)
                ),
              })),
            "lastAt",
            "desc"
          );
          return {
            profile: serializeProfile(profile),
            ...summarizeSupport(rows),
            releases: releases.map((r) => omit(r, "lastAt")),
          };
        }),
        "lastAt",
        "desc"
      ).map((r) => omit(r, "lastAt"));

      res.json({ results });
    } catch (e) {
      next(e);
    }
  }

  GET.apiDoc = {
    summary:
      "Returns the profiles the logged-in user supported, with the releases they supported on each. Only for the user themself",
    parameters: [
      {
        in: "path",
        name: "userId",
        required: true,
        type: "string",
      },
      {
        in: "query",
        name: "year",
        required: false,
        type: "string",
        description: "Only count support from this calendar year (UTC)",
      },
    ],
    responses: {
      200: {
        description: "Supported profiles, most recent first",
        schema: {
          type: "object",
          properties: {
            results: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  profile: { $ref: "#/definitions/Artist" },
                  paid: { type: "boolean" },
                  sources: { type: "array", items: { type: "string" } },
                  releases: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        trackGroup: { $ref: "#/definitions/TrackGroup" },
                        paid: { type: "boolean" },
                        sources: { type: "array", items: { type: "string" } },
                      },
                    },
                  },
                },
              },
            },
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
