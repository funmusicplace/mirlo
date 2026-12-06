export type ZipEntry = {
  path: string;
  size: number;
  read: () => Promise<Blob>;
};

export const readZipEntries = async (file: Blob): Promise<ZipEntry[]> => {
  const { BlobReader, BlobWriter, ZipReader, configure } =
    await import("@zip.js/zip.js/lib/zip-core-native.js");
  configure({ useWebWorkers: false });
  const entries = await new ZipReader(new BlobReader(file)).getEntries();
  return entries
    .filter((entry) => !entry.directory)
    .map((entry) => ({
      path: entry.filename,
      size: entry.uncompressedSize,
      read: () => entry.getData(new BlobWriter()),
    }));
};
