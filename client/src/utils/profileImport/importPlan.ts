import { ImportEntry } from "./importEntries";

export type ImportSource = "mirlo" | "faircamp";

export type ImportReleaseStatus = "published" | "unlisted" | "draft";

export type ImportArtistCredit = {
  name: string;
  isProfile?: boolean;
  role?: string | null;
  appearsAs?: "MAIN" | "FEATURED" | "CREDITS_ONLY" | null;
};

export type ImportTrack = {
  order: number;
  title?: string | null;
  description?: string | null;
  lyrics?: string | null;
  isrc?: string | null;
  iswc?: string | null;
  license?: string | null;
  minPrice?: number | null;
  allowIndividualSale?: boolean | null;
  isPreview?: boolean | null;
  artists: ImportArtistCredit[];
  audio: ImportEntry | null;
};

export type ImportPrice = {
  currency: string;
  minPrice: number | null;
  suggestedPrice: number | null;
};

export type ImportRelease = {
  key: string;
  origin: string;
  title: string | null;
  urlSlug?: string | null;
  type?: string | null;
  releaseDate?: string | null;
  publishedAt?: string | null;
  status: ImportReleaseStatus;
  wasOnline: boolean;
  isPublic?: boolean;
  defaultIsPreview?: boolean | null;
  isGettable?: boolean | null;
  isPreorder?: boolean;
  scheduleEndOnReleaseDate?: boolean;
  makeTracksPreviewableOnRelease?: boolean;
  about?: string | null;
  credits?: string | null;
  catalogNumber?: string | null;
  upc?: string | null;
  coverDescription?: string | null;
  coverCredit?: string | null;
  tags: string[];
  artists: ImportArtistCredit[];
  price: ImportPrice | null;
  cover: ImportEntry | null;
  tracks: ImportTrack[];
};

export type ImportLocationTag = {
  city: string;
  region?: string | null;
  country?: string | null;
};

export type ImportLink = {
  url: string;
  label?: string | null;
  type?: string | null;
};

type ImportTourDate = {
  date: string;
  location?: string | null;
  ticketsUrl?: string | null;
};

export type ImportProfile = {
  name: string;
  urlSlug?: string | null;
  shortDescription?: string | null;
  bio?: string | null;
  location?: string | null;
  locationTags: ImportLocationTag[];
  links: ImportLink[];
  colors?: Record<string, unknown> | null;
  sectionTitles?: Record<string, unknown> | null;
  tileBackgroundImage?: boolean;
  announcementText?: string | null;
  tourDates: ImportTourDate[];
  avatar: ImportEntry | null;
  background: ImportEntry | null;
};

export type ImportPostTier = { name: string; isFollowTier: boolean };

export type ImportPostPlayer =
  | { type: "trackGroup"; src: string; releaseOrigin: string }
  | {
      type: "track";
      src: string;
      releaseOrigin: string;
      order: number;
      title: string | null;
    };

export type ImportPost = {
  key: string;
  origin: string;
  title: string;
  urlSlug: string | null;
  publishedAt: string;
  isDraft: boolean;
  isPublic: boolean;
  shouldSendEmail?: boolean;
  minimumTier: ImportPostTier | null;
  tiers: ImportPostTier[];
  content: string | null;
  featuredImage: string | null;
  featuredImageCredit: string | null;
  files: Map<string, ImportEntry>;
  players: ImportPostPlayer[];
};

export type ImportPlan = {
  source: ImportSource;
  profile: ImportProfile;
  releases: ImportRelease[];
  posts?: ImportPost[];
  siteArtists?: string[];
};

export const AUDIO_EXTENSIONS = [
  "flac",
  "wav",
  "aif",
  "aiff",
  "aifc",
  "alac",
  "m4a",
  "aac",
  "mp3",
  "ogg",
  "opus",
];

export type ImportIdentity = {
  artistId: number;
  name: string;
  names: string[];
};

export type ImportSession = {
  pendingProfileId?: number;
};
