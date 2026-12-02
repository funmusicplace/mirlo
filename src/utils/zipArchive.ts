const SIG_CENTRAL_FILE_HEADER = 0x02014b50;
const SIG_END_OF_CENTRAL_DIRECTORY = 0x06054b50;
const SIG_ZIP64_END_OF_CENTRAL_DIRECTORY = 0x06064b50;
const SIG_ZIP64_END_OF_CENTRAL_DIRECTORY_LOCATOR = 0x07064b50;
const ZIP64_EXTRA_ID = 0x0001;
const ZIP64_MAGIC = 0xffffffff;
const ZIP64_MAGIC_SHORT = 0xffff;
const MIN_VERSION_ZIP64 = 45;
const END_OF_CENTRAL_DIRECTORY_LENGTH = 22;
const ZIP64_LOCATOR_LENGTH = 20;

export const ZIP_TAIL_LENGTH =
  END_OF_CENTRAL_DIRECTORY_LENGTH + ZIP64_LOCATOR_LENGTH + 56;

export type CentralDirectoryEntry = {
  fileNameRaw: Buffer;
  versionMadeBy: number;
  versionNeededToExtract: number;
  generalPurposeBitFlag: number;
  compressionMethod: number;
  lastModFileTime: number;
  lastModFileDate: number;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  internalFileAttributes: number;
  externalFileAttributes: number;
  localHeaderOffset: number;
};

const uint16 = (value: number) => {
  const buffer = Buffer.alloc(2);
  buffer.writeUInt16LE(value);
  return buffer;
};

const uint32 = (value: number) => {
  const buffer = Buffer.alloc(4);
  buffer.writeUInt32LE(value);
  return buffer;
};

const uint64 = (value: number) => {
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64LE(BigInt(value));
  return buffer;
};

/**
 * Returns where the central directory starts in a release zip written by the
 * archiver package in generate-album (it doesn't write any archive comment).
 * It only needs the end of the file, where the zip end records are.
 */
export const readCentralDirectoryOffset = (tail: Buffer) => {
  const endOffset = tail.length - END_OF_CENTRAL_DIRECTORY_LENGTH;
  if (tail.readUInt32LE(endOffset) !== SIG_END_OF_CENTRAL_DIRECTORY) {
    throw new Error("zip: end of central directory not found");
  }
  const offset = tail.readUInt32LE(endOffset + 16);
  if (offset !== ZIP64_MAGIC) {
    return offset;
  }
  const locatorOffset = endOffset - ZIP64_LOCATOR_LENGTH;
  if (
    tail.readUInt32LE(locatorOffset) !==
    SIG_ZIP64_END_OF_CENTRAL_DIRECTORY_LOCATOR
  ) {
    throw new Error("zip: ZIP64 locator not found");
  }
  const zip64EndOffset = locatorOffset - 56;
  if (
    tail.readUInt32LE(zip64EndOffset) !== SIG_ZIP64_END_OF_CENTRAL_DIRECTORY
  ) {
    throw new Error("zip: ZIP64 end of central directory not found");
  }
  return Number(tail.readBigUInt64LE(zip64EndOffset + 48));
};

const centralFileHeader = (entry: CentralDirectoryEntry) => {
  const isZip64 =
    entry.uncompressedSize >= ZIP64_MAGIC ||
    entry.compressedSize >= ZIP64_MAGIC ||
    entry.localHeaderOffset >= ZIP64_MAGIC;
  const extra = isZip64
    ? Buffer.concat([
        uint16(ZIP64_EXTRA_ID),
        uint16(24),
        uint64(entry.uncompressedSize),
        uint64(entry.compressedSize),
        uint64(entry.localHeaderOffset),
      ])
    : Buffer.alloc(0);

  return Buffer.concat([
    uint32(SIG_CENTRAL_FILE_HEADER),
    uint16(entry.versionMadeBy),
    uint16(isZip64 ? MIN_VERSION_ZIP64 : entry.versionNeededToExtract),
    uint16(entry.generalPurposeBitFlag),
    uint16(entry.compressionMethod),
    uint16(entry.lastModFileTime),
    uint16(entry.lastModFileDate),
    uint32(entry.crc32),
    uint32(isZip64 ? ZIP64_MAGIC : entry.compressedSize),
    uint32(isZip64 ? ZIP64_MAGIC : entry.uncompressedSize),
    uint16(entry.fileNameRaw.length),
    uint16(extra.length),
    uint16(0),
    uint16(0),
    uint16(entry.internalFileAttributes),
    uint32(entry.externalFileAttributes),
    uint32(isZip64 ? ZIP64_MAGIC : entry.localHeaderOffset),
    entry.fileNameRaw,
    extra,
  ]);
};

/**
 * The release zips are copied one after another without their file lists,
 * so this writes one list for the whole archive that says where to find
 * each file. Same ZIP64 rules as archiver.
 */
export const writeCentralDirectory = (
  entries: CentralDirectoryEntry[],
  centralDirectoryOffset: number
) => {
  const centralDirectory = Buffer.concat(entries.map(centralFileHeader));
  const centralDirectoryLength = centralDirectory.length;
  const isZip64 =
    entries.length >= ZIP64_MAGIC_SHORT ||
    centralDirectoryLength >= ZIP64_MAGIC ||
    centralDirectoryOffset >= ZIP64_MAGIC;

  const zip64End = isZip64
    ? Buffer.concat([
        uint32(SIG_ZIP64_END_OF_CENTRAL_DIRECTORY),
        uint64(44),
        uint16(MIN_VERSION_ZIP64),
        uint16(MIN_VERSION_ZIP64),
        uint32(0),
        uint32(0),
        uint64(entries.length),
        uint64(entries.length),
        uint64(centralDirectoryLength),
        uint64(centralDirectoryOffset),
        uint32(SIG_ZIP64_END_OF_CENTRAL_DIRECTORY_LOCATOR),
        uint32(0),
        uint64(centralDirectoryOffset + centralDirectoryLength),
        uint32(1),
      ])
    : Buffer.alloc(0);

  const end = Buffer.concat([
    uint32(SIG_END_OF_CENTRAL_DIRECTORY),
    uint16(0),
    uint16(0),
    uint16(isZip64 ? ZIP64_MAGIC_SHORT : entries.length),
    uint16(isZip64 ? ZIP64_MAGIC_SHORT : entries.length),
    uint32(isZip64 ? ZIP64_MAGIC : centralDirectoryLength),
    uint32(isZip64 ? ZIP64_MAGIC : centralDirectoryOffset),
    uint16(0),
  ]);

  return Buffer.concat([centralDirectory, zip64End, end]);
};
