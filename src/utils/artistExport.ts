import prisma from "@mirlo/prisma";
import { Prisma } from "@mirlo/prisma/client";
import filenamify from "filenamify";

import { ExportFile, imageFile } from "./exportFiles";
import {
  artistManifest,
  FaircampDownloadAccess,
  faircampDate,
  faircampPermalink,
  faircampPrice,
  FaircampReleaseVisibility,
  multitrackManifest,
  siteManifest,
  uniquePermalink,
} from "./faircamp";
import { getClient } from "./getClient";
import { buildPostExportFiles, ExportedPost } from "./postExport";
import {
  resolveReleaseArtists,
  trackGroupArtistsInclude,
} from "./releaseArtists";
import { getCachedDefaultCurrency, getInstanceName } from "./settings";
import { trackFileStems } from "./tracks";

const ARTIST_EXPORT_FORMAT_VERSION = 1;
const FAIRCAMP_DOWNLOAD_FORMATS = ["flac", "mp3"];

export const MIRLO_EXPORT_FILE_NAME = "mirlo.json";
const BACKGROUND_FILE_NAME = "background.webp";
const AVATAR_FILE_NAME = "avatar.webp";
const ARTIST_PERMALINK_FALLBACK = "artist";
const UNTITLED_RELEASE_PERMALINK = "untitled";
const TEMPORARY_SLUG_PREFIX = "mi-temp-slug";

const profileExportInclude = {
  avatar: true,
  background: true,
  tourDates: { orderBy: { date: "asc" } },
  profileLocationTags: { include: { locationTag: true } },
} satisfies Prisma.ProfileInclude;

const releaseExportInclude = {
  trackGroupArtists: trackGroupArtistsInclude,
  tags: { include: { tag: true } },
  paymentToUser: { select: { currency: true } },
  tracks: {
    where: { deletedAt: null },
    orderBy: [{ order: "asc" }, { id: "asc" }],
    include: {
      license: true,
      trackArtists: { orderBy: [{ order: "asc" }, { id: "asc" }] },
      audio: { select: { uploadState: true } },
    },
  },
} satisfies Prisma.TrackGroupInclude;

type ExportProfile = Prisma.ProfileGetPayload<{
  include: typeof profileExportInclude & {
    user: { select: { currency: true } };
  };
}>;
type ExportRelease = Prisma.TrackGroupGetPayload<{
  include: typeof releaseExportInclude;
}>;

const loadProfile = (profileId: number) =>
  prisma.profile.findFirstOrThrow({
    where: { id: profileId },
    include: {
      ...profileExportInclude,
      user: { select: { currency: true } },
    },
  });

const loadReleases = (profileId: number) =>
  prisma.trackGroup.findMany({
    where: { profileId, isHiddenTrackGroupForSongDrafts: false },
    include: releaseExportInclude,
    orderBy: [{ releaseDate: "asc" }, { id: "asc" }],
  });

const exportedProfile = (
  profile: ExportProfile,
  files: { avatar?: string; background?: string }
) => {
  const { properties } = profile;
  return {
    name: profile.name,
    urlSlug: profile.urlSlug,
    shortDescription: profile.shortDescription,
    bio: profile.bio,
    location: profile.location,
    locationTags: profile.profileLocationTags.map(({ locationTag }) => ({
      city: locationTag.city,
      region: locationTag.region,
      country: locationTag.country,
    })),
    links: profile.linksJson.map((link: any) => ({
      url: link.url,
      label: link.linkLabel || null,
      type: link.linkType ?? null,
    })),
    colors: properties?.colors ?? null,
    sectionTitles: properties?.titles ?? null,
    tileBackgroundImage: properties?.tileBackgroundImage ?? false,
    announcementText: profile.announcementText,
    merchStoreUrl: profile.merchStoreURL,
    tourDates: profile.tourDates.map((tourDate) => ({
      date: tourDate.date.toISOString(),
      location: tourDate.location,
      ticketsUrl: tourDate.ticketsUrl,
    })),
    avatar: files.avatar ?? null,
    background: files.background ?? null,
  };
};

const releaseCurrency = (release: ExportRelease, profile: ExportProfile) =>
  release.paymentToUser?.currency ??
  profile.user?.currency ??
  getCachedDefaultCurrency();

const isReleaseOnline = (release: ExportRelease, now: Date) =>
  !!release.publishedAt && release.publishedAt <= now;

const audioFileNames = (release: ExportRelease, profile: ExportProfile) => {
  const { releaseArtists } = resolveReleaseArtists(
    release.trackGroupArtists,
    profile
  );
  return trackFileStems(
    release.tracks.filter((track) => track.audio?.uploadState === "SUCCESS"),
    releaseArtists
  );
};

const exportedRelease = (
  release: ExportRelease,
  profile: ExportProfile,
  folder: string | null,
  now: Date
) => {
  const fileNames = folder ? audioFileNames(release, profile) : new Map();
  return {
    id: release.id,
    folder,
    title: release.title,
    urlSlug: release.urlSlug,
    type: release.type,
    releaseDate: release.releaseDate?.toISOString() ?? null,
    publishedAt: release.publishedAt?.toISOString() ?? null,
    published: isReleaseOnline(release, now),
    isPublic: release.isPublic,
    isGettable: release.isGettable,
    isPreorder: release.isPreorder,
    scheduleEndOnReleaseDate: release.scheduleEndOnReleaseDate,
    makeTracksPreviewableOnRelease: release.makeTracksPreviewableOnRelease,
    defaultIsPreview: release.defaultIsPreview,
    about: release.about,
    credits: release.credits,
    catalogNumber: release.catalogNumber,
    upc: release.upc,
    coverDescription: release.coverImageAlt,
    coverCredit: release.coverCredit,
    tags: release.tags.map(({ tag }) => tag.tag),
    artists: release.trackGroupArtists.map((row) => ({
      name: row.artistName,
      isProfile: row.profileId === profile.id,
    })),
    price: {
      currency: releaseCurrency(release, profile),
      minPrice: release.minPrice,
      suggestedPrice: release.suggestedPrice,
      isPriceFixed: release.isPriceFixed,
    },
    tracks: release.tracks.map((track) => ({
      order: track.order,
      title: track.title,
      description: track.description,
      lyrics: track.lyrics,
      isrc: track.isrc,
      iswc: track.iswc,
      license: track.license?.short ?? null,
      minPrice: track.minPrice,
      allowIndividualSale: track.allowIndividualSale,
      isPreview: track.isPreview,
      audioFileName: fileNames.get(track.id) ?? null,
      artists: track.trackArtists.map((trackArtist) => ({
        name: trackArtist.artistName,
        isProfile: trackArtist.artistId === profile.id,
        role: trackArtist.role,
        appearsAs: trackArtist.appearsAs,
      })),
    })),
  };
};

const artistFolderName = (profile: ExportProfile, taken: Set<string>) => {
  const base = filenamify(profile.name, { maxLength: 80 }) || "artist";
  return taken.has(base.toLowerCase()) ? `${base} (artist)` : base;
};

const releaseVisibility = (
  release: ExportRelease,
  now: Date
): FaircampReleaseVisibility => {
  if (!isReleaseOnline(release, now)) {
    return "offline";
  }
  return release.isPublic ? "public" : "unlisted";
};

const releaseDownloadAccess = (
  isDownloadable: boolean,
  price: string | undefined
): FaircampDownloadAccess => {
  if (!isDownloadable) {
    return "disabled";
  }
  return price ? "paycurtain" : "free";
};

const paymentInfo = (
  release: ExportRelease,
  profile: ExportProfile,
  client: { applicationUrl: string },
  instanceName: string
) =>
  `You can pay for this release on [${instanceName}](${client.applicationUrl}/${profile.urlSlug}/release/${release.urlSlug}).`;

const artistPermalink = (profile: ExportProfile) =>
  faircampPermalink(profile.urlSlug) || ARTIST_PERMALINK_FALLBACK;

const releasePermalinkSource = (release: ExportRelease) =>
  release.urlSlug.startsWith(TEMPORARY_SLUG_PREFIX)
    ? release.title?.trim() || UNTITLED_RELEASE_PERMALINK
    : release.urlSlug;

const releaseArtistNames = (release: ExportRelease, profile: ExportProfile) =>
  resolveReleaseArtists(release.trackGroupArtists, profile).releaseArtists.map(
    (artist) => artist.name
  );

const reservedPermalinks = (
  profile: ExportProfile,
  archivedReleases: ExportRelease[]
) =>
  new Set([
    artistPermalink(profile),
    ...archivedReleases
      .flatMap((release) => releaseArtistNames(release, profile))
      .filter((name) => name !== profile.name)
      .map(faircampPermalink)
      .filter(Boolean),
  ]);

const buildProfileFiles = async (
  profile: ExportProfile,
  artistFolder: string,
  withFaircampManifest: boolean
) => {
  const avatar = await imageFile(
    profile.avatar,
    `${artistFolder}/${AVATAR_FILE_NAME}`
  );
  const background = await imageFile(profile.background, BACKGROUND_FILE_NAME);
  const files: ExportFile[] = [avatar, background].filter(
    (file): file is ExportFile => file !== null
  );
  const exported = exportedProfile(profile, {
    avatar: avatar?.name,
    background: background?.name,
  });

  if (withFaircampManifest) {
    files.push({
      name: `${artistFolder}/artist.eno`,
      data: artistManifest({
        name: profile.name,
        permalink: artistPermalink(profile),
        backgroundImage: background ? `../${BACKGROUND_FILE_NAME}` : undefined,
        shortDescription: profile.shortDescription,
        bio: profile.bio,
        links: exported.links,
      }),
    });
  }

  return { files, exported };
};

const exportMetadata = async () => {
  const client = await getClient();
  const instanceName = await getInstanceName();
  return {
    client,
    instanceName,
    header: {
      formatVersion: ARTIST_EXPORT_FORMAT_VERSION,
      exportedAt: new Date().toISOString(),
      instance: { name: instanceName, url: client.applicationUrl },
    },
  };
};

const mirloFile = (content: object): ExportFile => ({
  name: MIRLO_EXPORT_FILE_NAME,
  data: `${JSON.stringify(content, null, 2)}\n`,
});

const profileIdentity = (profile: ExportProfile) => ({
  name: profile.name,
  urlSlug: profile.urlSlug,
});

export type ExportContents = {
  includeProfile: boolean;
  includePosts: boolean;
};

const includedProfileFiles = async (
  profile: ExportProfile,
  artistFolder: string,
  withFaircampManifests: boolean,
  includeProfile: boolean
): Promise<{ files: ExportFile[]; exported?: object }> =>
  includeProfile
    ? buildProfileFiles(profile, artistFolder, withFaircampManifests)
    : { files: [] };

export const buildDirectExportFiles = async (
  profileId: number,
  { includeProfile, includePosts }: ExportContents
) => {
  const profile = await loadProfile(profileId);
  const { header } = await exportMetadata();
  const profileFiles = await includedProfileFiles(
    profile,
    artistFolderName(profile, new Set()),
    profile.type !== "LABEL",
    includeProfile
  );
  const posts = includePosts
    ? await buildPostExportFiles(profileId)
    : undefined;
  return {
    profileName: profile.name,
    files: [
      ...profileFiles.files,
      ...(posts?.files ?? []),
      mirloFile({
        ...header,
        profile: profileFiles.exported ?? profileIdentity(profile),
        posts: posts?.posts,
      }),
    ],
  };
};

export type ArchivedRelease = { folder: string; hasJpgCover: boolean };

export const buildCatalogExportFiles = async ({
  profileId,
  archivedReleases,
  asFaircampSite,
  linkPaymentsToInstance,
  includeProfile = true,
  posts,
}: {
  profileId: number;
  archivedReleases: Map<number, ArchivedRelease>;
  asFaircampSite: boolean;
  linkPaymentsToInstance: boolean;
  includeProfile?: boolean;
  posts?: ExportedPost[];
}) => {
  const profile = await loadProfile(profileId);
  const releases = await loadReleases(profileId);
  const { header, client, instanceName } = await exportMetadata();
  const now = new Date();
  const folders = new Set(
    [...archivedReleases.values()].map(({ folder }) => folder.toLowerCase())
  );
  const artistFolder = artistFolderName(profile, folders);
  const withFaircampManifests = asFaircampSite && profile.type !== "LABEL";
  const { files, exported } = await includedProfileFiles(
    profile,
    artistFolder,
    withFaircampManifests,
    includeProfile
  );

  if (withFaircampManifests) {
    const permalinks = reservedPermalinks(
      profile,
      releases.filter((release) => archivedReleases.has(release.id))
    );
    files.push({
      name: "site.eno",
      data: siteManifest({
        title: profile.name,
        downloadFormats: FAIRCAMP_DOWNLOAD_FORMATS,
      }),
    });

    for (const release of releases) {
      const archived = archivedReleases.get(release.id);
      if (!archived) {
        continue;
      }
      const isDownloadable = release.isGettable && !release.isPreorder;
      const price =
        isDownloadable && release.minPrice && release.minPrice > 0
          ? faircampPrice({
              minPrice: release.minPrice,
              currency: releaseCurrency(release, profile),
              isPriceFixed: release.isPriceFixed,
            })
          : undefined;
      files.push({
        name: `${archived.folder}/multitrack.eno`,
        data: multitrackManifest({
          title: release.title ?? "",
          permalink: uniquePermalink(
            permalinks,
            releasePermalinkSource(release)
          ),
          released: faircampDate(release.releaseDate),
          artists: releaseArtistNames(release, profile),
          cover: archived.hasJpgCover ? "cover.jpg" : undefined,
          coverDescription: release.coverImageAlt,
          visibility: releaseVisibility(release, now),
          downloadAccess: releaseDownloadAccess(isDownloadable, price),
          price,
          about: release.about,
          paymentInfo:
            price && linkPaymentsToInstance
              ? paymentInfo(release, profile, client, instanceName)
              : undefined,
        }),
      });
    }
  }

  files.push(
    mirloFile({
      ...header,
      profile: exported ?? profileIdentity(profile),
      posts,
      releases: releases.map((release) =>
        exportedRelease(
          release,
          profile,
          archivedReleases.get(release.id)?.folder ?? null,
          now
        )
      ),
    })
  );
  return files;
};
