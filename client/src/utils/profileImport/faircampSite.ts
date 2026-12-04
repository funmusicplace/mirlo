import {
  EnoDocument,
  enoEntries,
  enoFlag,
  enoList,
  enoText,
  parseEno,
} from "./eno";
import {
  entryExtension,
  entryFolder,
  entryName,
  ImportEntry,
  readText,
} from "./importEntries";
import {
  AUDIO_EXTENSIONS,
  ImportLink,
  ImportPlan,
  ImportPrice,
  ImportRelease,
  ImportReleaseStatus,
  ImportTrack,
} from "./importPlan";

const IMAGE_EXTENSIONS = ["jpg", "jpeg", "png", "webp", "gif"];

const leadingNumber = (name: string) => {
  const match = name.match(/^\s*(\d+)/);
  return match ? Number(match[1]) : undefined;
};

const SITE_MANIFESTS = ["site.eno", "catalog.eno"];
const RELEASE_MANIFESTS = ["release.eno", "multitrack.eno"];
const ARTIST_MANIFEST = "artist.eno";
const TRACK_MANIFEST = "track.eno";
const INHERITED_PREFIX = "*.";
const LOCKED_DOWNLOAD_ACCESS = ["disabled", "code", "external"];

type Folder = {
  path: string;
  files: ImportEntry[];
  manifests: Map<string, EnoDocument>;
};

const parentOf = (path: string) => path.split("/").slice(0, -1).join("/");

const resolvePath = (folder: string, relative: string) => {
  const segments = folder ? folder.split("/") : [];
  for (const segment of relative.replace(/\\/g, "/").split("/")) {
    if (segment === "..") {
      segments.pop();
    } else if (segment && segment !== ".") {
      segments.push(segment);
    }
  }
  return segments.join("/");
};

const isAudio = (entry: ImportEntry) =>
  AUDIO_EXTENSIONS.includes(entryExtension(entry));

const isImage = (entry: ImportEntry) =>
  IMAGE_EXTENSIONS.includes(entryExtension(entry));

const readFolders = async (files: ImportEntry[]) => {
  const folders = new Map<string, Folder>();
  for (const entry of files) {
    const path = entryFolder(entry);
    const folder: Folder = folders.get(path) ?? {
      path,
      files: [],
      manifests: new Map(),
    };
    folder.files.push(entry);
    if (entryExtension(entry) === "eno") {
      folder.manifests.set(entryName(entry), parseEno(await readText(entry)));
    }
    folders.set(path, folder);
  }
  return folders;
};

const manifestOf = (folder: Folder | undefined, names: string[]) =>
  names.map((name) => folder?.manifests.get(name)).find(Boolean);

const ancestorsOf = (path: string) => {
  const ancestors: string[] = [];
  for (let current = parentOf(path); ; current = parentOf(current)) {
    ancestors.unshift(current);
    if (current === "") {
      return ancestors;
    }
  }
};

const addInheritedKeys = (manifest: EnoDocument, inherited: EnoDocument) => {
  for (const [key, value] of manifest) {
    if (key.startsWith(INHERITED_PREFIX)) {
      inherited.set(key.slice(INHERITED_PREFIX.length), value);
    }
  }
};

const inheritedFor = (folders: Map<string, Folder>, path: string) => {
  const inherited: EnoDocument = new Map();
  for (const ancestor of ancestorsOf(path)) {
    for (const manifest of folders.get(ancestor)?.manifests.values() ?? []) {
      addInheritedKeys(manifest, inherited);
    }
  }
  return inherited;
};

const withInherited = (
  folders: Map<string, Folder>,
  path: string,
  manifest: EnoDocument | undefined
): EnoDocument =>
  new Map([...inheritedFor(folders, path), ...(manifest ?? [])]);

const fileIn = (
  folders: Map<string, Folder>,
  folderPath: string,
  relative: string | undefined
) => {
  if (!relative) {
    return undefined;
  }
  const path = resolvePath(folderPath, relative);
  return folders
    .get(parentOf(path))
    ?.files.find((entry) => entry.path === path);
};

const firstImage = (folder: Folder, except?: ImportEntry) => {
  const images = folder.files.filter(
    (entry) => isImage(entry) && entry !== except
  );
  return (
    images.find((entry) => /cover/i.test(entryName(entry))) ?? images[0] ?? null
  );
};

const faircampPrice = (value: string | undefined): ImportPrice | null => {
  if (!value) {
    return null;
  }
  const currency = value.match(/\b([a-z]{3})\b/i)?.[1];
  const amount = value.match(/(\d+(?:[.,]\d+)?)/)?.[1];
  if (!currency || amount === undefined) {
    return null;
  }
  return {
    currency: currency.toLowerCase(),
    minPrice: Math.round(Number(amount.replace(",", ".")) * 100),
    suggestedPrice: null,
  };
};

const faircampLink = (item: string): ImportLink | null => {
  const tokens = item.trim().split(/\s+/);
  const url = tokens.pop();
  if (!url) {
    return null;
  }
  return { url, label: tokens.join(" ") || null, type: null };
};

const releaseStatus = (manifest: EnoDocument): ImportReleaseStatus => {
  const visibility = enoText(manifest, "visibility");
  if (visibility === "offline" || visibility === "hidden") {
    return "draft";
  }
  if (visibility === "unlisted" || enoFlag(manifest, "unlisted")) {
    return "unlisted";
  }
  return "published";
};

const manifestArtists = (manifest: EnoDocument) => [
  ...enoList(manifest, "artists"),
  ...enoList(manifest, "artist"),
];

const isoDate = (value: string | undefined) =>
  value && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00.000Z`).toISOString()
    : null;

const isTrackFolder = (folders: Map<string, Folder>, folder: Folder) =>
  !manifestOf(folder, RELEASE_MANIFESTS) &&
  (folder.manifests.has(TRACK_MANIFEST) ||
    (folder.path !== "" &&
      !!manifestOf(folders.get(parentOf(folder.path)), RELEASE_MANIFESTS)));

const trackFolders = (folders: Map<string, Folder>, releasePath: string) =>
  [...folders.values()].filter(
    (folder) =>
      parentOf(folder.path) === releasePath &&
      folder.path !== releasePath &&
      folder.files.some(isAudio) &&
      isTrackFolder(folders, folder)
  );

const readTracks = (
  folders: Map<string, Folder>,
  release: Folder
): ImportTrack[] => {
  const loose = release.files.filter(isAudio).map((audio) => ({
    audio,
    manifest: undefined as EnoDocument | undefined,
    sortName: entryName(audio),
  }));
  const nested = trackFolders(folders, release.path).map((folder) => ({
    audio: folder.files.find(isAudio)!,
    manifest: folder.manifests.get(TRACK_MANIFEST),
    sortName: folder.path.split("/").pop() ?? folder.path,
  }));
  const position = (track: (typeof loose)[number]) =>
    Number(track.manifest && enoText(track.manifest, "number")) ||
    leadingNumber(track.sortName) ||
    Infinity;

  return [...loose, ...nested]
    .sort(
      (a, b) =>
        position(a) - position(b) || a.sortName.localeCompare(b.sortName)
    )
    .map((track, index) => ({
      order: index + 1,
      title: track.manifest ? (enoText(track.manifest, "title") ?? null) : null,
      artists: track.manifest
        ? manifestArtists(track.manifest).map((name) => ({ name }))
        : [],
      audio: track.audio,
    }));
};

const isDownloadable = (manifest: EnoDocument) =>
  enoList(manifest, "download_formats").length > 0 &&
  !LOCKED_DOWNLOAD_ACCESS.includes(enoText(manifest, "download_access") ?? "");

const readRelease = (
  folders: Map<string, Folder>,
  folder: Folder,
  profileName: string,
  siteId: string
): ImportRelease => {
  const manifest = withInherited(
    folders,
    folder.path,
    manifestOf(folder, RELEASE_MANIFESTS)
  );
  const artists = manifestArtists(manifest);
  const releaseDate = isoDate(
    enoText(manifest, "released") ?? enoText(manifest, "release_date")
  );
  const visibleStatus = releaseStatus(manifest);
  const isUpcoming = !!releaseDate && new Date(releaseDate) > new Date();
  const title =
    enoText(manifest, "title") ?? (folder.path.split("/").pop() || null);
  const urlSlug = enoText(manifest, "permalink") ?? null;
  return {
    key: folder.path,
    origin: `faircamp:${siteId}/${urlSlug ?? folder.path}`,
    title,
    urlSlug,
    releaseDate,
    status: isUpcoming ? "draft" : visibleStatus,
    wasOnline: visibleStatus !== "draft" && !isUpcoming,
    isPublic: visibleStatus !== "unlisted",
    isGettable: isDownloadable(manifest),
    about: enoText(manifest, "more") ?? enoText(manifest, "synopsis") ?? null,
    coverDescription: enoText(manifest, "cover_description") ?? null,
    tags: [],
    artists: (artists.length > 0 ? artists : [profileName]).map((name) => ({
      name,
    })),
    price:
      enoText(manifest, "download_access") === "paycurtain"
        ? faircampPrice(enoText(manifest, "price"))
        : null,
    cover:
      fileIn(folders, folder.path, enoText(manifest, "cover")) ??
      firstImage(folder),
    tracks: readTracks(folders, folder),
  };
};

const pickArtistFolder = (artistFolders: Folder[]) =>
  artistFolders.find((folder) =>
    enoFlag(folder.manifests.get(ARTIST_MANIFEST)!, "homepage")
  ) ?? artistFolders[0];

const themeBackground = (manifest: EnoDocument) =>
  enoEntries(manifest, "theme.dark").background_image ??
  enoEntries(manifest, "theme.light").background_image ??
  enoEntries(manifest, "theme").background_image;

const profileName = (
  artist: EnoDocument,
  site: EnoDocument,
  releaseFolders: Folder[]
) =>
  enoText(artist, "name") ??
  enoText(site, "title") ??
  releaseFolders.flatMap((folder) =>
    manifestArtists(manifestOf(folder, RELEASE_MANIFESTS) ?? new Map())
  )[0] ??
  "";

const profileBackground = (
  folders: Map<string, Folder>,
  artistFolder: Folder | undefined,
  artist: EnoDocument,
  site: EnoDocument
) =>
  (artistFolder &&
    fileIn(folders, artistFolder.path, themeBackground(artist))) ??
  fileIn(folders, "", themeBackground(site));

const profileAvatar = (
  folders: Map<string, Folder>,
  artistFolder: Folder | undefined,
  artist: EnoDocument,
  background: ImportEntry | undefined
) => {
  if (!artistFolder) {
    return null;
  }
  return (
    fileIn(
      folders,
      artistFolder.path,
      enoText(artist, "image") ?? enoEntries(artist, "image").file
    ) ?? firstImage(artistFolder, background)
  );
};

export const looksLikeFaircampSite = (files: ImportEntry[]) =>
  files.some(
    (entry) =>
      isAudio(entry) ||
      SITE_MANIFESTS.includes(entry.path) ||
      [...RELEASE_MANIFESTS, ARTIST_MANIFEST].includes(entryName(entry))
  );

export const readFaircampSite = async (
  files: ImportEntry[]
): Promise<ImportPlan> => {
  const folders = await readFolders(files);
  const root = folders.get("");
  const site = manifestOf(root, SITE_MANIFESTS) ?? new Map();
  const artistFolders = [...folders.values()].filter((folder) =>
    folder.manifests.has(ARTIST_MANIFEST)
  );
  const artistFolder = pickArtistFolder(artistFolders);
  const artist = artistFolder?.manifests.get(ARTIST_MANIFEST) ?? new Map();
  const releaseFolders = [...folders.values()].filter(
    (folder) =>
      !!manifestOf(folder, RELEASE_MANIFESTS) ||
      (folder.files.some(isAudio) && !isTrackFolder(folders, folder))
  );
  const name = profileName(artist, site, releaseFolders);
  const background = profileBackground(folders, artistFolder, artist, site);

  return {
    source: "faircamp",
    profile: {
      name,
      urlSlug: enoText(artist, "permalink") ?? null,
      shortDescription: enoText(artist, "synopsis") ?? null,
      bio: enoText(artist, "more") ?? null,
      locationTags: [],
      links: enoList(artist, "links")
        .map(faircampLink)
        .filter((link): link is ImportLink => link !== null),
      tourDates: [],
      avatar: profileAvatar(folders, artistFolder, artist, background),
      background: background ?? null,
    },
    releases: releaseFolders
      .sort((a, b) => a.path.localeCompare(b.path))
      .map((folder) =>
        readRelease(
          folders,
          folder,
          name,
          enoText(site, "base_url") ?? enoText(site, "title") ?? ""
        )
      ),
    siteArtists: artistFolders.map(
      (folder) =>
        enoText(folder.manifests.get(ARTIST_MANIFEST)!, "name") ?? folder.path
    ),
  };
};
