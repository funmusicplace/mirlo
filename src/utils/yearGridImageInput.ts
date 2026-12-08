import { Image, Profile, YearGrid, YearGridKind } from "@mirlo/prisma/client";

import logger from "../logger";

import { getClient } from "./getClient";
import { MAX_GRID_ITEMS } from "./grid";
import { getSiteSettings } from "./settings";
import { getStoredImageBuffer } from "./storage";
import {
  findPublishedReleases,
  findVisibleProfiles,
  inOrder,
} from "./supportedProfiles";
import { loadYearGridFonts } from "./yearGridFonts";
import type { YearGridImageInput } from "./yearGridImage";

const TILE_SIZE = 600;

type Colors = { background?: string; text?: string } | undefined;

const loadVariant = async (image: Image | null) => {
  const variant = image?.url.find((url) => url.endsWith(`-x${TILE_SIZE}`));
  if (!image || !variant) {
    return undefined;
  }
  try {
    return (await getStoredImageBuffer(image, `${variant}.webp`)).buffer;
  } catch (e) {
    logger.warn(`Year grid image: could not load image ${image.id}`, e);
    return undefined;
  }
};

const loadTiles = async (kind: YearGridKind, ids: number[]) => {
  const items =
    kind === "ARTISTS"
      ? inOrder(ids, await findVisibleProfiles(ids)).map((profile) => ({
          image: profile.avatar,
          label: profile.name,
        }))
      : inOrder(ids, await findPublishedReleases(ids)).map((release) => ({
          image: release.cover,
          label: release.title ?? "",
        }));
  return Promise.all(
    items.map(async ({ image, label }) => ({
      label,
      image: await loadVariant(image),
    }))
  );
};

const resolveColors = (profile: Colors, instance: Colors) => ({
  background: profile?.background ?? instance?.background ?? "#f5f0f0",
  text: profile?.text ?? instance?.text ?? "#111111",
});

export const loadYearGridImageInput = async (
  grid: YearGrid & { profile: Profile & { avatar: Image | null } }
): Promise<YearGridImageInput> => {
  const [settings, client, fonts, avatar, tiles] = await Promise.all([
    getSiteSettings(),
    getClient(),
    loadYearGridFonts(),
    loadVariant(grid.profile.avatar),
    loadTiles(grid.kind, grid.items.slice(0, MAX_GRID_ITEMS)),
  ]);
  const { profile } = grid;
  return {
    headline: grid.headline ?? `My ${grid.year} in music`,
    description: grid.description,
    name: profile.name || profile.urlSlug,
    address: `${new URL(client.applicationUrl).host}/${profile.urlSlug}`,
    colors: resolveColors(
      (profile.properties as { colors?: Colors } | null)?.colors,
      settings.settings?.instanceCustomization?.colors
    ),
    avatar,
    tiles,
    fonts,
  };
};
