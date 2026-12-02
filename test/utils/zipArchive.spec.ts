import assert from "node:assert";
import { PassThrough, Readable } from "node:stream";

import archiver from "archiver";
import { describe, it } from "mocha";
import yauzl from "yauzl";

import {
  CentralDirectoryEntry,
  readCentralDirectoryOffset,
  writeCentralDirectory,
  ZIP_TAIL_LENGTH,
} from "../../src/utils/zipArchive";

const buildZip = async (files: { name: string; content: Buffer }[]) => {
  const archive = archiver("zip", { store: true });
  const output = new PassThrough();
  const chunks: Buffer[] = [];
  output.on("data", (chunk) => chunks.push(chunk));
  const done = new Promise((resolve) => output.on("end", resolve));
  archive.pipe(output);
  for (const file of files) {
    archive.append(Readable.from([file.content]), { name: file.name });
  }
  await archive.finalize();
  await done;
  return Buffer.concat(chunks);
};

const readEntries = async (
  reader: yauzl.RandomAccessReader | Buffer,
  size: number
) => {
  const zipfile = Buffer.isBuffer(reader)
    ? await yauzl.fromBufferPromise(reader, { decodeStrings: false })
    : await yauzl.fromRandomAccessReaderPromise(reader, size, {
        decodeStrings: false,
      });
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
  return entries;
};

class SparseReader extends yauzl.RandomAccessReader {
  private start: number;
  private content: Buffer;

  constructor(start: number, content: Buffer) {
    super();
    this.start = start;
    this.content = content;
  }

  _readStreamForRange(start: number, end: number) {
    const buffer = Buffer.alloc(end - start);
    this.content.copy(
      buffer,
      Math.max(0, this.start - start),
      Math.max(0, start - this.start),
      Math.max(0, end - this.start)
    );
    return Readable.from([buffer]);
  }
}

describe("utils/zipArchive", () => {
  it("rewrites archiver's central directory byte for byte", async () => {
    const zip = await buildZip([
      { name: "Artist - Album/1-One.flac", content: Buffer.alloc(3000, 1) },
      { name: "Artist - Album/2-Été.flac", content: Buffer.alloc(5000, 2) },
    ]);
    const offset = readCentralDirectoryOffset(
      zip.subarray(zip.length - ZIP_TAIL_LENGTH)
    );
    const entries = await readEntries(zip, zip.length);

    assert.ok(
      writeCentralDirectory(entries, offset).equals(zip.subarray(offset))
    );
  });

  it("switches to ZIP64 for entries placed beyond 4 GiB", async () => {
    const zip = await buildZip([
      { name: "a.flac", content: Buffer.alloc(100, 1) },
    ]);
    const offset = readCentralDirectoryOffset(
      zip.subarray(zip.length - ZIP_TAIL_LENGTH)
    );
    const [entry] = await readEntries(zip, zip.length);
    const farOffset = 5 * 1024 ** 3;
    const centralDirectoryOffset = farOffset + offset;
    const centralDirectory = writeCentralDirectory(
      [{ ...entry, localHeaderOffset: farOffset }],
      centralDirectoryOffset
    );
    const size = centralDirectoryOffset + centralDirectory.length;

    const [parsed] = await readEntries(
      new SparseReader(centralDirectoryOffset, centralDirectory),
      size
    );

    assert.equal(parsed.localHeaderOffset, farOffset);
    assert.equal(parsed.crc32, entry.crc32);
    assert.equal(
      readCentralDirectoryOffset(
        centralDirectory.subarray(centralDirectory.length - ZIP_TAIL_LENGTH)
      ),
      centralDirectoryOffset
    );
  });
});
