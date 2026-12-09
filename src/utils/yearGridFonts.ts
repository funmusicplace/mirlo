import fs from "node:fs/promises";
import path from "node:path";

import { FontFormat } from "@mirlo/prisma/client";
import { minBy, once } from "lodash";
import decompress from "wawoff2/decompress";

import logger from "../logger";
import type { FontWithFiles } from "../serializers/font";

import type { SettingsType } from "./settings";
import { getFontFileBuffer } from "./storage";

const FALLBACK_FONT = path.join(
  __dirname,
  "..",
  "..",
  "client",
  "public",
  "fonts",
  "cubano-sharp.otf"
);

export const toOpenType = async (data: Buffer, format: FontFormat) =>
  format === "woff2" ? Buffer.from(await decompress(data)) : data;

const distanceToWeight =
  (weight: number) => (file: FontWithFiles["files"][number]) =>
    Math.max(file.weightMin - weight, weight - file.weightMax, 0);

const loadInstanceFont = async (
  font: FontWithFiles | null | undefined,
  weight: number
) => {
  const normal = font?.files.filter((file) => file.style === "normal") ?? [];
  const file = minBy(normal, distanceToWeight(weight));
  if (!font || !file) {
    return undefined;
  }
  try {
    const { buffer } = await getFontFileBuffer(font.id, file.id, file.format);
    return buffer && (await toOpenType(buffer, file.format));
  } catch (e) {
    logger.warn(`Year grid image: could not load font ${font.id}`, e);
    return undefined;
  }
};

export const loadFallbackFonts = once(async () => {
  const data = await fs.readFile(FALLBACK_FONT);
  return [
    { name: "heading", data },
    { name: "body", data },
  ];
});

export const loadYearGridFonts = async (
  settings: Pick<SettingsType, "headingFont" | "bodyFont">
) => {
  const [headingFont, bodyFont] = await Promise.all([
    loadInstanceFont(settings.headingFont, 700),
    loadInstanceFont(settings.bodyFont, 400),
  ]);
  const heading = headingFont ?? bodyFont;
  const body = bodyFont ?? headingFont;
  if (!heading || !body) {
    return loadFallbackFonts();
  }
  return [
    { name: "heading", data: heading },
    { name: "body", data: body },
  ];
};
