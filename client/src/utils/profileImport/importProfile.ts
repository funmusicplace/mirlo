import { QueryClient } from "@tanstack/react-query";
import {
  queryArtistLocationTags,
  queryLocationTags,
} from "queries/locationTags";
import api from "services/api";

import { fileFromEntry, ImportEntry } from "./importEntries";
import { rethrowRunError } from "./importErrors";
import { ImportLocationTag, ImportProfile } from "./importPlan";

const sameText = (a?: string | null, b?: string | null) =>
  (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

export const createProfile = async (name: string, userId: number) => {
  const { result } = await api.post<Partial<Artist>, { result: Artist }>(
    "manage/artists",
    { name, userId }
  );
  return result.id;
};

type ProfileStep = "details" | "avatar" | "background" | "location";

export type ProfileReport = {
  failedSteps: ProfileStep[];
  takenSlug?: string;
};

const isEmpty = (value: unknown) =>
  value === null ||
  value === undefined ||
  value === "" ||
  (Array.isArray(value) && value.length === 0);

const profileBody = (profile: ImportProfile) => ({
  name: profile.name,
  shortDescription: profile.shortDescription ?? undefined,
  bio: profile.bio ?? undefined,
  location: profile.location ?? undefined,
  linksJson: profile.links.map((link) => ({
    url: link.url,
    linkLabel: link.label ?? undefined,
    linkType: link.type ?? undefined,
  })),
  tourDates: profile.tourDates,
  announcementText: profile.announcementText ?? undefined,
});

const profileProperties = (profile: ImportProfile) => ({
  ...(profile.colors ? { colors: profile.colors } : {}),
  ...(profile.sectionTitles ? { titles: profile.sectionTitles } : {}),
  ...(profile.tileBackgroundImage ? { tileBackgroundImage: true } : {}),
});

const emptyFieldsOnly = (current: Artist, profile: ImportProfile) => {
  const body = profileBody(profile);
  const currentValues: Record<keyof typeof body, unknown> = {
    name: current.name,
    shortDescription: current.shortDescription,
    bio: current.bio,
    location: current.location,
    linksJson: current.linksJson,
    tourDates: current.tourDates,
    announcementText: current.announcementText,
  };
  const keys = (Object.keys(body) as (keyof typeof body)[]).filter(
    (key) => key !== "name" && isEmpty(currentValues[key])
  );
  const properties = profileProperties(profile);
  return {
    ...Object.fromEntries(keys.map((key) => [key, body[key]])),
    properties: {
      ...(current.properties?.titles ? {} : { titles: properties.titles }),
      ...(current.properties?.tileBackgroundImage !== undefined
        ? {}
        : { tileBackgroundImage: properties.tileBackgroundImage }),
    },
  };
};

const isSlugTaken = async (urlSlug: string, artistId: number) => {
  const { result } = await api.get<{ exists: boolean }>(
    `artists/testExistence?urlSlug=${encodeURIComponent(urlSlug)}&forArtistId=${artistId}`
  );
  return result.exists;
};

const fullProfile = async (
  artistId: number,
  profile: ImportProfile,
  report: ProfileReport
) => {
  const body = {
    ...profileBody(profile),
    properties: profileProperties(profile),
  };
  if (!profile.urlSlug) {
    return body;
  }
  if (await isSlugTaken(profile.urlSlug, artistId)) {
    report.takenSlug = profile.urlSlug;
    return body;
  }
  return { ...body, urlSlug: profile.urlSlug };
};

const findLocationTag = async (
  queryClient: QueryClient,
  tag: ImportLocationTag
) => {
  const results = await queryClient.fetchQuery(queryLocationTags(tag.city));
  return results.find(
    (candidate) =>
      sameText(candidate.city, tag.city) &&
      (!tag.country || sameText(candidate.country, tag.country)) &&
      (!tag.region || sameText(candidate.region, tag.region))
  );
};

const addLocationTag = async (
  queryClient: QueryClient,
  artistId: number,
  tag: ImportLocationTag
) => {
  const found = await findLocationTag(queryClient, tag);
  if (found) {
    await api.post(`manage/artists/${artistId}/locationTags`, {
      locationTagId: found.id,
    });
  }
};

const uploadImage = async (endpoint: string, entry: ImportEntry | null) => {
  if (entry) {
    await api.uploadFile(endpoint, [await fileFromEntry(entry)]);
  }
};

type ProfileTarget = {
  queryClient: QueryClient;
  artistId: number;
  profile: ImportProfile;
};

type ProfileImportStep = { step: ProfileStep; run: () => Promise<unknown> };

const profileSteps = (
  { queryClient, artistId, profile }: ProfileTarget,
  current: (Artist & { hasLocationTags: boolean }) | undefined,
  report: ProfileReport
) => {
  const steps: ProfileImportStep[] = [
    {
      step: "details",
      run: async () =>
        api.put(
          `manage/artists/${artistId}`,
          current
            ? emptyFieldsOnly(current, profile)
            : await fullProfile(artistId, profile, report)
        ),
    },
  ];
  if (!current?.avatar) {
    steps.push({
      step: "avatar",
      run: () =>
        uploadImage(`manage/artists/${artistId}/avatar`, profile.avatar),
    });
  }
  if (!current?.background) {
    steps.push({
      step: "background",
      run: () =>
        uploadImage(
          `manage/artists/${artistId}/background`,
          profile.background
        ),
    });
  }
  if (!current?.hasLocationTags) {
    steps.push(
      ...profile.locationTags.map((tag) => ({
        step: "location" as const,
        run: () => addLocationTag(queryClient, artistId, tag),
      }))
    );
  }
  return steps;
};

export const importProfile = async ({
  queryClient,
  artistId,
  profile,
  isNewProfile,
  signal,
}: {
  queryClient: QueryClient;
  artistId: number;
  profile: ImportProfile;
  isNewProfile: boolean;
  signal: AbortSignal;
}): Promise<ProfileReport> => {
  const report: ProfileReport = { failedSteps: [] };
  const current = isNewProfile
    ? undefined
    : {
        ...(await api.get<Artist>(`manage/artists/${artistId}`)).result,
        hasLocationTags:
          (await queryClient.fetchQuery(queryArtistLocationTags(artistId)))
            .length > 0,
      };
  const steps = profileSteps(
    { queryClient, artistId, profile },
    current,
    report
  );
  for (const { step, run } of steps) {
    signal.throwIfAborted();
    try {
      await run();
    } catch (e) {
      rethrowRunError(e);
      if (!report.failedSteps.includes(step)) {
        report.failedSteps.push(step);
      }
    }
  }
  return report;
};
