import { PassThrough, Readable } from "stream";

import archiver from "archiver";
import yauzl from "yauzl";

import { ArchivedRelease } from "./artistExport";
import { appendEntries, ExportEntry, ExportFile } from "./exportFiles";
import {
  abortArchiveUpload,
  catalogExportArchiveKey,
  completeArchiveUpload,
  copyArchivePart,
  readDownloadsRange,
  removeDownloadsObject,
  startArchiveUpload,
  statZip,
  uploadArchivePart,
  uploadDownloadsZip,
  zipKey,
  ZipTarget,
} from "./storage";
import {
  CentralDirectoryEntry,
  readCentralDirectoryOffset,
  writeCentralDirectory,
  ZIP_TAIL_LENGTH,
} from "./zipArchive";

const MIB = 1024 * 1024;
const MIN_PART_SIZE = 5 * MIB;
const MAX_COPY_RANGE = 512 * MIB;
const SMALL_PART_FLUSH = 8 * MIB;
const TAIL_FETCH_LENGTH = 0xffff + ZIP_TAIL_LENGTH;

type StoredSource = { key: string; trackGroupId: number | null };

type Block = {
  source: { stored: StoredSource } | { body: Buffer };
  bodyLength: number;
  entries: CentralDirectoryEntry[];
};

type StoredExtraZip = { key: string; size: number };

type ArchivedReleases = Map<number, ArchivedRelease>;

export type ExtraFilesBuilder = (
  archivedReleases: ArchivedReleases
) => Promise<ExportFile[]>;

class StoredZipReader extends yauzl.RandomAccessReader {
  private key: string;
  private size: number;
  private tail: Buffer;

  constructor(key: string, size: number, tail: Buffer) {
    super();
    this.key = key;
    this.size = size;
    this.tail = tail;
  }

  _readStreamForRange(start: number, end: number): Readable {
    const tailStart = this.size - this.tail.length;
    if (start >= tailStart) {
      return Readable.from([
        this.tail.subarray(start - tailStart, end - tailStart),
      ]);
    }
    const stream = new PassThrough();
    readDownloadsRange(this.key, start, end - 1).then(
      (buffer) => stream.end(buffer),
      (error) => stream.destroy(error)
    );
    return stream;
  }
}

const readEntries = async (zipfile: yauzl.ZipFile) => {
  const entries: CentralDirectoryEntry[] = [];
  for await (const entry of zipfile.eachEntry()) {
    entries.push({
      fileNameRaw: entry.fileNameRaw,
      versionMadeBy: entry.versionMadeBy,
      versionNeededToExtract: entry.versionNeededToExtract,
      generalPurposeBitFlag: entry.generalPurposeBitFlag,
      compressionMethod: entry.compressionMethod,
      lastModFileTime: entry.lastModFileTime,
      lastModFileDate: entry.lastModFileDate,
      crc32: entry.crc32,
      compressedSize: entry.compressedSize,
      uncompressedSize: entry.uncompressedSize,
      internalFileAttributes: entry.internalFileAttributes,
      externalFileAttributes: entry.externalFileAttributes,
      localHeaderOffset: entry.relativeOffsetOfLocalHeader,
    });
  }
  zipfile.close();
  return entries;
};

const readBlock = async (
  stored: StoredSource,
  size: number
): Promise<Block> => {
  const tail = await readDownloadsRange(
    stored.key,
    Math.max(0, size - TAIL_FETCH_LENGTH),
    size - 1
  );
  const zipfile = await yauzl.fromRandomAccessReaderPromise(
    new StoredZipReader(stored.key, size, tail),
    size,
    { decodeStrings: false, validateEntrySizes: false }
  );
  return {
    source: { stored },
    bodyLength: readCentralDirectoryOffset(tail),
    entries: await readEntries(zipfile),
  };
};

const zipFiles = (files: ExportFile[]) =>
  new Promise<Buffer>((resolve, reject) => {
    const archive = archiver("zip", { store: true });
    const chunks: Buffer[] = [];
    archive.on("data", (chunk: Buffer) => chunks.push(chunk));
    archive.on("end", () => resolve(Buffer.concat(chunks)));
    archive.on("error", reject);
    for (const file of files) {
      archive.append(file.data, { name: file.name });
    }
    archive.finalize();
  });

const readGeneratedBlock = async (files: ExportFile[]): Promise<Block> => {
  const body = await zipFiles(files);
  const zipfile = await yauzl.fromBufferPromise(body, {
    decodeStrings: false,
    validateEntrySizes: false,
  });
  return {
    source: { body },
    bodyLength: readCentralDirectoryOffset(
      body.subarray(Math.max(0, body.length - TAIL_FETCH_LENGTH))
    ),
    entries: await readEntries(zipfile),
  };
};

const archivedRelease = (block: Block): ArchivedRelease | null => {
  const firstName = block.entries[0]?.fileNameRaw.toString("utf8");
  const folder = firstName?.includes("/") ? firstName.split("/")[0] : null;
  if (!folder) {
    return null;
  }
  return {
    folder,
    hasJpgCover: block.entries.some(
      (entry) => entry.fileNameRaw.toString("utf8") === `${folder}/cover.jpg`
    ),
  };
};

const archivedReleases = (blocks: Block[]): ArchivedReleases => {
  const releases: ArchivedReleases = new Map();
  for (const block of blocks) {
    const release = archivedRelease(block);
    const trackGroupId =
      "stored" in block.source ? block.source.stored.trackGroupId : null;
    if (trackGroupId !== null && release) {
      releases.set(trackGroupId, release);
    }
  }
  return releases;
};

const copyRanges = (length: number) => {
  const count = Math.ceil(length / MAX_COPY_RANGE);
  const step = Math.ceil(length / count);
  return Array.from({ length: count }, (_, index) => ({
    start: index * step,
    end: Math.min(length, (index + 1) * step) - 1,
  }));
};

const uploadArchive = async (
  key: string,
  blocks: Block[],
  centralDirectory: Buffer
) => {
  const uploadId = await startArchiveUpload(key);
  const parts: { PartNumber: number; ETag?: string }[] = [];
  const nextPart = () => ({ key, uploadId, partNumber: parts.length + 1 });

  try {
    let pending: Buffer[] = [];
    let pendingLength = 0;

    for (const block of blocks) {
      const { source } = block;
      if ("stored" in source && block.bodyLength >= MIN_PART_SIZE) {
        for (const range of copyRanges(block.bodyLength)) {
          parts.push(
            await copyArchivePart(nextPart(), {
              key: source.stored.key,
              ...range,
            })
          );
        }
        continue;
      }
      const body =
        "stored" in source
          ? await readDownloadsRange(source.stored.key, 0, block.bodyLength - 1)
          : source.body.subarray(0, block.bodyLength);
      pending.push(body);
      pendingLength += body.length;
      if (pendingLength >= SMALL_PART_FLUSH) {
        parts.push(await uploadArchivePart(nextPart(), Buffer.concat(pending)));
        pending = [];
        pendingLength = 0;
      }
    }

    parts.push(
      await uploadArchivePart(
        nextPart(),
        Buffer.concat([...pending, centralDirectory])
      )
    );
    await completeArchiveUpload(key, uploadId, parts);
  } catch (e) {
    await abortArchiveUpload(key, uploadId).catch(() => undefined);
    throw e;
  }
};

const blocksStillStored = async (targets: ZipTarget[], format: string) => {
  const missing: ZipTarget[] = [];
  const stored: { target: ZipTarget; size: number }[] = [];
  for (const target of targets) {
    const stat = await statZip(target, format);
    if (stat?.ContentLength) {
      stored.push({ target, size: stat.ContentLength });
    } else {
      missing.push(target);
    }
  }
  return { missing, stored };
};

export const assembleArchive = async ({
  catalogExportId,
  format,
  targets,
  buildExtraFiles,
  storeExtras,
}: {
  catalogExportId: number;
  format: string;
  targets: ZipTarget[];
  buildExtraFiles: ExtraFilesBuilder;
  storeExtras: () => Promise<StoredExtraZip[]>;
}): Promise<
  { missing: ZipTarget[] } | { key: string; archiveSize: number }
> => {
  const { missing, stored } = await blocksStillStored(targets, format);
  if (missing.length > 0) {
    return { missing };
  }

  const storedExtras = await storeExtras();
  try {
    const blocks: Block[] = [];
    const sources = [
      ...stored.map(({ target, size }) => ({
        source: {
          key: zipKey(target, format),
          trackGroupId: target.trackGroupId,
        },
        size,
      })),
      ...storedExtras.map(({ key, size }) => ({
        source: { key, trackGroupId: null },
        size,
      })),
    ];
    for (const { source, size } of sources) {
      const block = await readBlock(source, size);
      if (block.bodyLength > 0) {
        blocks.push(block);
      }
    }
    blocks.push(
      await readGeneratedBlock(await buildExtraFiles(archivedReleases(blocks)))
    );
    blocks.sort(
      (a, b) =>
        Number(b.bodyLength >= MIN_PART_SIZE) -
        Number(a.bodyLength >= MIN_PART_SIZE)
    );

    let offset = 0;
    const entries: CentralDirectoryEntry[] = [];
    for (const block of blocks) {
      for (const entry of block.entries) {
        entries.push({
          ...entry,
          localHeaderOffset: offset + entry.localHeaderOffset,
        });
      }
      offset += block.bodyLength;
    }
    const centralDirectory = writeCentralDirectory(entries, offset);

    const key = catalogExportArchiveKey(catalogExportId);
    await uploadArchive(key, blocks, centralDirectory);
    return { key, archiveSize: offset + centralDirectory.length };
  } catch (e) {
    const afterFailure = await blocksStillStored(targets, format);
    if (afterFailure.missing.length > 0) {
      return { missing: afterFailure.missing };
    }
    throw e;
  } finally {
    await Promise.all(
      storedExtras.map(({ key }) =>
        removeDownloadsObject(key).catch(() => undefined)
      )
    );
  }
};

export const storeEntriesAsZip = async (
  key: string,
  entries: ExportEntry[]
): Promise<StoredExtraZip> => {
  const archive = archiver("zip", { store: true });
  const pass = new PassThrough();
  archive.on("error", (error) => pass.destroy(error));
  archive.pipe(pass);
  const uploadDone = uploadDownloadsZip(key, pass);

  try {
    await Promise.all([
      uploadDone,
      appendEntries(archive, entries, uploadDone).then(() =>
        archive.finalize()
      ),
    ]);
    return { key, size: archive.pointer() };
  } catch (e) {
    const error = e instanceof Error ? e : new Error(String(e));
    pass.destroy(error);
    archive.abort();
    await uploadDone.catch(() => undefined);
    throw error;
  }
};
