import { buffer } from "node:stream/consumers";
import { crc32 } from "node:zlib";

import yauzl from "yauzl";

export const unzip = async (data: Buffer) => {
  const zipfile = await yauzl.fromBufferPromise(data);
  const files = new Map<string, Buffer>();
  for await (const entry of zipfile.eachEntry()) {
    if (entry.fileName.endsWith("/")) {
      continue;
    }
    const content = await buffer(await zipfile.openReadStreamPromise(entry));
    if (crc32(content) !== entry.crc32) {
      throw new Error(`${entry.fileName} doesn't match its checksum`);
    }
    files.set(entry.fileName, content);
  }
  zipfile.close();
  return files;
};
