import { Prisma, YearGridKind } from "@mirlo/prisma/client";
import { keyBy } from "lodash";

import { serializeProfile } from "../serializers/artist";
import { processSingleTrackGroup } from "../serializers/trackGroup";

import { whereForVisibleProfile } from "./artist";
import {
  findPublishedReleases,
  findVisibleProfiles,
} from "./supportedProfiles";

const inOrder = <T extends { id: number }>(ids: number[], rows: T[]) => {
  const byId = keyBy(rows, "id");
  return ids.flatMap((id) => byId[id] ?? []);
};

export const findGridItems = async (kind: YearGridKind, ids: number[]) =>
  kind === "ARTISTS"
    ? inOrder(ids, await findVisibleProfiles(ids)).map((profile) => ({
        image: profile.avatar,
        label: profile.name,
        serialized: serializeProfile(profile),
      }))
    : inOrder(ids, await findPublishedReleases(ids)).map((release) => ({
        image: release.cover,
        label: release.title ?? "",
        serialized: processSingleTrackGroup(release),
      }));

export const wherePublishedYearGrid = (
  profileId: number,
  year: number
): Prisma.YearGridWhereInput => ({
  year,
  publishedAt: { not: null },
  profile: {
    ...whereForVisibleProfile(),
    id: profileId,
    isListenerProfile: true,
  },
});
