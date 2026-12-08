import {
  entryExtension,
  entryFolder,
  entryName,
  ImportEntry,
  readText,
} from "./importEntries";
import {
  AUDIO_EXTENSIONS,
  ImportPlan,
  ImportPost,
  ImportPostTier,
  ImportPostPlayer,
  ImportRelease,
  ImportReleaseStatus,
  ImportTrack,
} from "./importPlan";

const MIRLO_EXPORT_FILE_NAME = "mirlo.json";
const SUPPORTED_FORMAT_VERSION = 1;
const COVER_FILE_NAMES = ["cover.jpg", "cover.webp"];

type ExportedTrack = {
  order: number | null;
  title: string | null;
  description: string | null;
  lyrics: string | null;
  isrc: string | null;
  iswc: string | null;
  license: string | null;
  minPrice: number | null;
  allowIndividualSale: boolean | null;
  isPreview: boolean;
  audioFileName: string | null;
  artists: {
    name: string | null;
    isProfile: boolean;
    role: string | null;
    appearsAs: "MAIN" | "FEATURED" | "CREDITS_ONLY" | null;
  }[];
};

type ExportedRelease = {
  id?: number;
  folder: string | null;
  title: string | null;
  urlSlug: string | null;
  type: string | null;
  releaseDate: string | null;
  publishedAt: string | null;
  published: boolean;
  isPublic: boolean;
  isGettable: boolean;
  isPreorder: boolean;
  scheduleEndOnReleaseDate?: boolean;
  makeTracksPreviewableOnRelease?: boolean;
  defaultIsPreview: boolean;
  about: string | null;
  credits: string | null;
  catalogNumber: string | null;
  upc: string | null;
  coverDescription: string | null;
  coverCredit: string | null;
  tags: string[];
  artists: { name: string | null; isProfile: boolean }[];
  price: {
    currency: string;
    minPrice: number | null;
    suggestedPrice: number | null;
  } | null;
  tracks: ExportedTrack[];
};

type ExportedProfile = {
  name: string;
  urlSlug: string | null;
  shortDescription: string | null;
  bio: string | null;
  location: string | null;
  locationTags: {
    city: string;
    region: string | null;
    country: string | null;
  }[];
  links: { url: string; label: string | null; type: string | null }[];
  colors: Record<string, unknown> | null;
  sectionTitles: Record<string, unknown> | null;
  tileBackgroundImage: boolean;
  announcementText: string | null;
  tourDates: {
    date: string;
    location: string | null;
    ticketsUrl: string | null;
  }[];
  avatar: string | null;
  background: string | null;
};

type ExportedPostPlayer =
  | { type: "trackGroup"; src: string; releaseId: number }
  | {
      type: "track";
      src: string;
      releaseId: number;
      order: number;
      title: string | null;
    };

type ExportedPost = {
  id: number;
  folder: string;
  title: string;
  urlSlug: string | null;
  publishedAt: string;
  isDraft: boolean;
  isPublic: boolean;
  shouldSendEmail?: boolean;
  minimumSubscriptionTier: ImportPostTier | null;
  subscriptionTiers: ImportPostTier[];
  content: string | null;
  featuredImage: string | null;
  featuredImageCredit: string | null;
  players: ExportedPostPlayer[];
};

type MirloExport = {
  formatVersion: number;
  instance?: { url?: string };
  profile: ExportedProfile;
  releases?: ExportedRelease[];
  posts?: ExportedPost[];
};

const mirloReleaseOrigin = (instanceUrl: string, id: number | string) =>
  `mirlo:${instanceUrl}/${id}`;

const importedPost = (
  post: ExportedPost,
  files: ImportEntry[],
  instanceUrl: string
): ImportPost => ({
  ...post,
  key: post.folder,
  origin: `mirlo:${instanceUrl}/post/${post.id}`,
  minimumTier: post.minimumSubscriptionTier,
  tiers: post.subscriptionTiers ?? [],
  files: new Map(
    files
      .filter((entry) => entry.path.startsWith(`${post.folder}/`))
      .map((entry) => [entry.path.slice(post.folder.length + 1), entry])
  ),
  players: (post.players ?? []).map(
    ({ releaseId, ...player }): ImportPostPlayer => ({
      ...player,
      releaseOrigin: mirloReleaseOrigin(instanceUrl, releaseId),
    })
  ),
});

export class UnsupportedExportError extends Error {}

const releaseStatus = (release: ExportedRelease): ImportReleaseStatus => {
  if (!release.published) {
    return "draft";
  }
  return release.isPublic ? "published" : "unlisted";
};

const withoutExtension = (name: string) => name.replace(/\.[^.]+$/, "");

const matchAudio = (tracks: ExportedTrack[], files: ImportEntry[]) =>
  tracks.map(
    (track) =>
      files.find(
        (entry) => withoutExtension(entryName(entry)) === track.audioFileName
      ) ?? null
  );

const comparableFolder = (folder: string) =>
  folder
    .split("/")
    .map((segment) => segment.replace(/[ .]+$/, ""))
    .join("/");

const filesInFolder = (release: ExportedRelease, files: ImportEntry[]) =>
  release.folder
    ? files.filter(
        (entry) =>
          comparableFolder(entryFolder(entry)) ===
          comparableFolder(release.folder!)
      )
    : [];

const importedTracks = (
  release: ExportedRelease,
  files: ImportEntry[]
): ImportTrack[] => {
  const audio = filesInFolder(release, files).filter((entry) =>
    AUDIO_EXTENSIONS.includes(entryExtension(entry))
  );
  const matched = matchAudio(release.tracks, audio);

  return release.tracks.map((track, index) => ({
    order: track.order ?? index + 1,
    title: track.title,
    description: track.description,
    lyrics: track.lyrics,
    isrc: track.isrc,
    iswc: track.iswc,
    license: track.license,
    minPrice: track.minPrice,
    allowIndividualSale: track.allowIndividualSale,
    isPreview: track.isPreview,
    artists: track.artists
      .filter((artist) => artist.name)
      .map((artist) => ({
        name: artist.name!,
        isProfile: artist.isProfile,
        role: artist.role,
        appearsAs: artist.appearsAs,
      })),
    audio: matched[index],
  }));
};

const releaseCover = (release: ExportedRelease, files: ImportEntry[]) => {
  const inFolder = filesInFolder(release, files);
  return (
    COVER_FILE_NAMES.map((name) =>
      inFolder.find((entry) => entryName(entry) === name)
    ).find(Boolean) ?? null
  );
};

const importedRelease = (
  release: ExportedRelease,
  files: ImportEntry[],
  index: number,
  instanceUrl: string
): ImportRelease => ({
  key: release.folder ?? release.urlSlug ?? `release-${index}`,
  origin: mirloReleaseOrigin(
    instanceUrl,
    release.id ?? release.urlSlug ?? index
  ),
  title: release.title,
  urlSlug: release.urlSlug,
  type: release.type,
  releaseDate: release.releaseDate,
  publishedAt: release.publishedAt,
  status: releaseStatus(release),
  wasOnline: release.published,
  isPublic: release.isPublic,
  defaultIsPreview: release.defaultIsPreview,
  isGettable: release.isGettable,
  isPreorder: release.isPreorder,
  scheduleEndOnReleaseDate: release.scheduleEndOnReleaseDate,
  makeTracksPreviewableOnRelease: release.makeTracksPreviewableOnRelease,
  about: release.about,
  credits: release.credits,
  catalogNumber: release.catalogNumber,
  upc: release.upc,
  coverDescription: release.coverDescription,
  coverCredit: release.coverCredit,
  tags: release.tags,
  artists: release.artists
    .filter((artist) => artist.name)
    .map((artist) => ({ name: artist.name!, isProfile: artist.isProfile })),
  price: release.price,
  cover: releaseCover(release, files),
  tracks: importedTracks(release, files),
});

const fileAt = (files: ImportEntry[], path: string | null) =>
  path ? (files.find((entry) => entry.path === path) ?? null) : null;

const isEmptyDraft = (release: ExportedRelease) =>
  !release.published && !release.title?.trim() && release.tracks.length === 0;

export const mirloManifest = (files: ImportEntry[]) =>
  files.find((entry) => entry.path === MIRLO_EXPORT_FILE_NAME);

export const readMirloExport = async (
  manifest: ImportEntry,
  files: ImportEntry[]
): Promise<ImportPlan> => {
  const content = JSON.parse(await readText(manifest)) as MirloExport;
  if (
    !Number.isInteger(content.formatVersion) ||
    content.formatVersion > SUPPORTED_FORMAT_VERSION ||
    !content.profile?.name
  ) {
    throw new UnsupportedExportError(
      `unsupported mirlo.json format ${content.formatVersion}`
    );
  }
  const { profile } = content;
  const instanceUrl = content.instance?.url ?? "";

  return {
    source: "mirlo",
    profile: {
      name: profile.name,
      urlSlug: profile.urlSlug,
      shortDescription: profile.shortDescription,
      bio: profile.bio,
      location: profile.location,
      locationTags: profile.locationTags ?? [],
      links: profile.links ?? [],
      colors: profile.colors,
      sectionTitles: profile.sectionTitles,
      tileBackgroundImage: profile.tileBackgroundImage,
      announcementText: profile.announcementText,
      tourDates: profile.tourDates ?? [],
      avatar: fileAt(files, profile.avatar),
      background: fileAt(files, profile.background),
    },
    releases: (content.releases ?? []).flatMap((release, index) =>
      isEmptyDraft(release)
        ? []
        : [importedRelease(release, files, index, instanceUrl)]
    ),
    posts: (content.posts ?? []).map((post) =>
      importedPost(post, files, instanceUrl)
    ),
  };
};
