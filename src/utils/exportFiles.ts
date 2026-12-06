import { once } from "events";
import { extname } from "path";

import { Archiver } from "archiver";

import logger from "../logger";

import { StoredImage } from "./images";
import { getImageVariantBuffer, getStoredImageFileBuffer } from "./storage";

export type ExportFile = { name: string; data: Buffer | string };

export type LazyExportFile = {
  name: string;
  load: () => Promise<Buffer | null>;
};

export type ExportEntry = ExportFile | LazyExportFile;

export const appendEntries = async (
  archive: Archiver,
  entries: ExportEntry[]
) => {
  for (const entry of entries) {
    const data = "load" in entry ? await entry.load() : entry.data;
    if (data === null) {
      continue;
    }
    const written = once(archive, "entry");
    archive.append(data, { name: entry.name });
    await written;
  }
};

const largestVariant = (image: StoredImage) =>
  image.url
    .map((url) => Number(url.match(/-x(\d+)$/)?.[1]))
    .filter((size) => Number.isFinite(size))
    .sort((a, b) => b - a)[0];

export const storedImageEntry = (
  image: StoredImage | null,
  nameWithoutExtension: string
): LazyExportFile | null => {
  const extension = extname(image?.url[0] ?? "");
  if (!image || !extension) {
    return null;
  }
  return {
    name: `${nameWithoutExtension}${extension}`,
    load: async () => {
      try {
        return (await getStoredImageFileBuffer(image)).buffer ?? null;
      } catch (e) {
        logger.error(`artist export: couldn't fetch image ${image.id}: ${e}`);
        return null;
      }
    },
  };
};

export const imageFile = async (
  image: StoredImage | null,
  name: string
): Promise<ExportFile | null> => {
  const size = image ? largestVariant(image) : undefined;
  if (!image || !size) {
    return null;
  }
  try {
    const { buffer } = await getImageVariantBuffer(image, `x${size}.webp`);
    return buffer ? { name, data: buffer } : null;
  } catch (e) {
    logger.error(`artist export: couldn't fetch image ${image.id}: ${e}`);
    return null;
  }
};
