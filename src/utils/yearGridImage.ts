import { sum } from "lodash";
import type { ReactNode } from "react";
import satori, { type Font } from "satori";
import sharp from "sharp";

import { heightOf, layoutGrid } from "./grid";

export type YearGridImageInput = {
  headline: string;
  description?: string | null;
  name: string;
  address: string;
  colors: { background: string; text: string };
  avatar?: Buffer;
  tiles: { image?: Buffer; label: string }[];
  fonts: Font[];
};

type Style = Record<string, string | number>;
type Colors = YearGridImageInput["colors"];
type Tile = { src?: string; label: string };

const el = (
  type: string,
  style: Style,
  children?: ReactNode | ReactNode[],
  props: Record<string, string | number> = {}
) => ({ type, key: null, props: { style, children, ...props } }) as ReactNode;

const asDataUri = async (image: Buffer, background: string) =>
  `data:image/jpeg;base64,${(await sharp(image).flatten({ background }).jpeg({ quality: 85 }).toBuffer()).toString("base64")}`;

const TILE_GAP = 6;

const tileEl = (tile: Tile, size: number, colors: Colors) =>
  tile.src
    ? el("img", { objectFit: "cover" }, undefined, {
        src: tile.src,
        width: size,
        height: size,
      })
    : el(
        "div",
        {
          display: "flex",
          boxSizing: "border-box",
          width: size,
          height: size,
          alignItems: "center",
          justifyContent: "center",
          padding: size * 0.06,
          backgroundColor: colors.text,
          color: colors.background,
          fontSize: size * 0.1,
          textAlign: "center",
        },
        tile.label
      );

const gridHeight = (rows: number[], width: number) =>
  sum(rows.map((count) => (width - TILE_GAP * (count - 1)) / count)) +
  TILE_GAP * (rows.length - 1);

const gridWidth = (rows: number[], height: number) =>
  rows.length === 0
    ? 0
    : (height -
        TILE_GAP * (rows.length - 1) +
        TILE_GAP * sum(rows.map((count) => (count - 1) / count))) /
      heightOf(rows);

const gridEl = (
  tiles: Tile[],
  width: number,
  colors: Colors,
  style: Style = {}
) => {
  const rows = layoutGrid(tiles.length);
  return el(
    "div",
    {
      display: "flex",
      flexDirection: "column",
      gap: TILE_GAP,
      width,
      backgroundColor: colors.background,
      ...style,
    },
    rows.map((count, index) => {
      const start = sum(rows.slice(0, index));
      return el(
        "div",
        { display: "flex", gap: TILE_GAP },
        tiles
          .slice(start, start + count)
          .map((tile) =>
            tileEl(tile, (width - TILE_GAP * (count - 1)) / count, colors)
          )
      );
    })
  );
};

const bylineEl = (name: string, address: string, avatar?: string) =>
  el("div", { display: "flex", alignItems: "flex-end", gap: 24 }, [
    ...(avatar
      ? [
          el("img", { borderRadius: 48, objectFit: "cover" }, undefined, {
            src: avatar,
            width: 96,
            height: 96,
          }),
        ]
      : []),
    el("div", { display: "flex", flexDirection: "column" }, [
      el("div", { fontSize: 40, lineHeight: 1.2 }, name),
      el("div", { fontSize: 30, lineHeight: 1, opacity: 0.8 }, address),
    ]),
  ]);

type Prepared = Omit<YearGridImageInput, "avatar" | "tiles" | "fonts"> & {
  avatar?: string;
  tiles: Tile[];
};

const frame = (width: number, height: number, colors: Colors): Style => ({
  display: "flex",
  position: "relative",
  overflow: "hidden",
  boxSizing: "border-box",
  width,
  height,
  backgroundColor: colors.background,
  color: colors.text,
  fontFamily: "body",
});

const STORY = { width: 1080, height: 1920 };

const storyEl = (card: Prepared) => {
  const rows = layoutGrid(card.tiles.length);
  const width = Math.max(STORY.width, gridWidth(rows, STORY.height));
  return el("div", frame(STORY.width, STORY.height, card.colors), [
    gridEl(card.tiles, width, card.colors, {
      position: "absolute",
      left: (STORY.width - width) / 2,
      top: (STORY.height - gridHeight(rows, width)) / 2,
    }),
    el(
      "div",
      {
        display: "flex",
        flexDirection: "column",
        justifyContent: "flex-end",
        gap: 32,
        position: "absolute",
        left: 0,
        bottom: 0,
        boxSizing: "border-box",
        width: STORY.width,
        height: 1000,
        padding: "0 72px 250px",
        color: "#ffffff",
        backgroundImage:
          "linear-gradient(to bottom, rgba(0,0,0,0), rgba(0,0,0,0.75) 55%, rgba(0,0,0,0.85))",
      },
      [
        el(
          "div",
          { display: "flex", fontFamily: "heading", fontSize: 72 },
          card.headline
        ),
        bylineEl(card.name, card.address, card.avatar),
      ]
    ),
  ]);
};

const OG = { width: 1200, height: 630, padding: 60, gap: 48 };

const ogEl = (card: Prepared) => {
  const rows = layoutGrid(card.tiles.length);
  const height = OG.height - OG.padding * 2;
  return el(
    "div",
    {
      ...frame(OG.width, OG.height, card.colors),
      padding: OG.padding,
      gap: OG.gap,
    },
    [
      el(
        "div",
        {
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          flex: 1,
          height,
        },
        [
          el("div", { display: "flex", flexDirection: "column", gap: 24 }, [
            el(
              "div",
              {
                display: "flex",
                fontFamily: "heading",
                fontSize: 56,
                lineHeight: 1,
              },
              card.headline
            ),
            ...(card.description
              ? [
                  el(
                    "div",
                    { display: "flex", fontSize: 28, lineHeight: 1.3 },
                    card.description
                  ),
                ]
              : []),
          ]),
          bylineEl(card.name, card.address, card.avatar),
        ]
      ),
      gridEl(card.tiles, gridWidth(rows, height), card.colors),
    ]
  );
};

const toPng = async (
  node: ReactNode,
  width: number,
  height: number,
  fonts: Font[]
) =>
  sharp(Buffer.from(await satori(node, { width, height, fonts })))
    .png()
    .toBuffer();

export const renderYearGridImages = async ({
  avatar,
  tiles,
  fonts,
  ...card
}: YearGridImageInput) => {
  const prepared: Prepared = {
    ...card,
    avatar: avatar && (await asDataUri(avatar, card.colors.background)),
    tiles: await Promise.all(
      tiles.map(async ({ image, label }) => ({
        label,
        src: image && (await asDataUri(image, card.colors.background)),
      }))
    ),
  };
  const [story, og] = await Promise.all([
    toPng(storyEl(prepared), STORY.width, STORY.height, fonts),
    toPng(ogEl(prepared), OG.width, OG.height, fonts),
  ]);
  return { story, og };
};
