import { PassThrough, Readable } from "stream";

import yauzl from "yauzl";

import {
  abortArchiveUpload,
  catalogExportArchiveKey,
  completeArchiveUpload,
  copyArchivePart,
  readZipRange,
  startArchiveUpload,
  statZip,
  uploadArchivePart,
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

type Block = {
  target: ZipTarget;
  bodyLength: number;
  entries: CentralDirectoryEntry[];
};

class StoredZipReader extends yauzl.RandomAccessReader {
  private target: ZipTarget;
  private format: string;
  private size: number;
  private tail: Buffer;

  constructor(target: ZipTarget, format: string, size: number, tail: Buffer) {
    super();
    this.target = target;
    this.format = format;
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
    readZipRange(this.target, this.format, start, end - 1).then(
      (buffer) => stream.end(buffer),
      (error) => stream.destroy(error)
    );
    return stream;
  }
}

const readBlock = async (
  target: ZipTarget,
  format: string,
  size: number
): Promise<Block> => {
  const tail = await readZipRange(
    target,
    format,
    Math.max(0, size - TAIL_FETCH_LENGTH),
    size - 1
  );
  const zipfile = await yauzl.fromRandomAccessReaderPromise(
    new StoredZipReader(target, format, size, tail),
    size,
    { decodeStrings: false, validateEntrySizes: false }
  );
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
  return { target, bodyLength: readCentralDirectoryOffset(tail), entries };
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
  format: string,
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
      if (block.bodyLength >= MIN_PART_SIZE) {
        for (const range of copyRanges(block.bodyLength)) {
          parts.push(
            await copyArchivePart(nextPart(), {
              target: block.target,
              format,
              ...range,
            })
          );
        }
        continue;
      }
      const body = await readZipRange(
        block.target,
        format,
        0,
        block.bodyLength - 1
      );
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

export const assembleArchive = async (
  catalogExportId: number,
  format: string,
  targets: ZipTarget[]
): Promise<{ missing: ZipTarget[] } | { key: string; archiveSize: number }> => {
  const { missing, stored } = await blocksStillStored(targets, format);
  if (missing.length > 0) {
    return { missing };
  }

  try {
    const blocks: Block[] = [];
    for (const { target, size } of stored) {
      const block = await readBlock(target, format, size);
      if (block.bodyLength > 0) {
        blocks.push(block);
      }
    }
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
    await uploadArchive(key, format, blocks, centralDirectory);
    return { key, archiveSize: offset + centralDirectory.length };
  } catch (e) {
    const afterFailure = await blocksStillStored(targets, format);
    if (afterFailure.missing.length > 0) {
      return { missing: afterFailure.missing };
    }
    throw e;
  }
};
