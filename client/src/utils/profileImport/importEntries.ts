import { readZipEntries, ZipEntry } from "utils/zip";

export type ImportEntry = ZipEntry;

const IGNORED_SEGMENTS = ["__MACOSX", "Thumbs.db", "desktop.ini"];

const isIgnored = (path: string) =>
  path
    .split("/")
    .some(
      (segment) => IGNORED_SEGMENTS.includes(segment) || segment.startsWith(".")
    );

const normalizePath = (path: string) =>
  path.replace(/\\/g, "/").replace(/^\/+/, "");

export const entryName = (entry: ImportEntry) =>
  entry.path.split("/").pop() ?? entry.path;

export const entryFolder = (entry: ImportEntry) =>
  entry.path.split("/").slice(0, -1).join("/");

export const entryExtension = (entry: ImportEntry) => {
  const name = entryName(entry);
  return name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
};

const ROOT_MARKERS = ["mirlo.json", "site.eno", "catalog.eno"];

const sharedRoot = (paths: string[]) => {
  const folders = paths.map((path) => path.split("/").slice(0, -1));
  const [first = []] = folders;
  let depth = 0;
  while (
    depth < first.length &&
    folders.every((folder) => folder[depth] === first[depth])
  ) {
    depth += 1;
  }
  return first.slice(0, depth).join("/");
};

const rootOf = (entries: ImportEntry[]) => {
  const markers = entries
    .filter((entry) => ROOT_MARKERS.includes(entryName(entry)))
    .sort((a, b) => a.path.split("/").length - b.path.split("/").length);
  if (markers.length > 0) {
    return entryFolder(markers[0]);
  }
  const root = sharedRoot(entries.map((entry) => entry.path));
  const hasLooseFiles = entries.some((entry) => entryFolder(entry) === root);
  return hasLooseFiles ? root.split("/").slice(0, -1).join("/") : root;
};

const relativeToRoot = (entries: ImportEntry[]): ImportEntry[] => {
  const kept = entries.filter((entry) => !isIgnored(entry.path));
  const root = rootOf(kept);
  if (!root) {
    return kept;
  }
  const prefix = `${root}/`;
  return kept
    .filter((entry) => entry.path.startsWith(prefix))
    .map((entry) => ({ ...entry, path: entry.path.slice(prefix.length) }));
};

export const entriesFromFolder = (files: File[]): ImportEntry[] =>
  relativeToRoot(
    files.map((file) => ({
      path: normalizePath(file.webkitRelativePath || file.name),
      size: file.size,
      read: async () => file,
    }))
  );

export const entriesFromZip = async (file: File): Promise<ImportEntry[]> => {
  const zipName = file.name.replace(/\.zip$/i, "").replace(/^\.+/, "");
  return relativeToRoot(
    (await readZipEntries(file)).map((entry) => ({
      ...entry,
      path: normalizePath(`${zipName}/${entry.path}`),
    }))
  );
};

export const readText = async (entry: ImportEntry) =>
  (await entry.read()).text();

export const fileFromEntry = async (entry: ImportEntry) =>
  new File([await entry.read()], entryName(entry));
