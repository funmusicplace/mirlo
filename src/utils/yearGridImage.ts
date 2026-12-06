import { sum } from "lodash";
import type { ReactNode } from "react";
import satori, { type Font } from "satori";
import sharp from "sharp";

import { GRID_HEIGHT_TO_WIDTH, heightOf, layoutGrid } from "./grid";

export const MAX_IMAGE_TILES = 30;

export type YearGridImageInput = {
  headline: string;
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

const asDataUri = async (image: Buffer) =>
  `data:image/jpeg;base64,${(await sharp(image).jpeg({ quality: 85 }).toBuffer()).toString("base64")}`;

const tileEl = (tile: Tile, size: number, gap: number, colors: Colors) => {
  const inner = size - gap * 2;
  return el(
    "div",
    {
      display: "flex",
      boxSizing: "border-box",
      width: size,
      height: size,
      padding: gap,
    },
    tile.src
      ? el("img", { objectFit: "cover" }, undefined, {
          src: tile.src,
          width: inner,
          height: inner,
        })
      : el(
          "div",
          {
            display: "flex",
            boxSizing: "border-box",
            width: inner,
            height: inner,
            alignItems: "center",
            justifyContent: "center",
            padding: inner * 0.06,
            backgroundColor: colors.text,
            color: colors.background,
            fontSize: inner * 0.1,
            textAlign: "center",
          },
          tile.label
        )
  );
};

const gridEl = (tiles: Tile[], boxWidth: number, colors: Colors) => {
  const shown = tiles.slice(0, MAX_IMAGE_TILES);
  const rows = layoutGrid(shown.length);
  const height = heightOf(rows);
  const width =
    boxWidth *
    (height > GRID_HEIGHT_TO_WIDTH ? GRID_HEIGHT_TO_WIDTH / height : 1);
  const gap = Math.round(boxWidth * 0.0075);
  return el(
    "div",
    { display: "flex", flexDirection: "column", width },
    rows.map((count, index) => {
      const start = sum(rows.slice(0, index));
      return el(
        "div",
        { display: "flex" },
        shown
          .slice(start, start + count)
          .map((tile) => tileEl(tile, width / count, gap, colors))
      );
    })
  );
};

const bylineEl = (name: string, address: string, avatar?: string) =>
  el("div", { display: "flex", alignItems: "center", gap: 24 }, [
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
      el("div", { fontSize: 40 }, name),
      el("div", { fontSize: 30, opacity: 0.8 }, address),
    ]),
  ]);

type Prepared = Omit<YearGridImageInput, "avatar" | "tiles" | "fonts"> & {
  avatar?: string;
  tiles: Tile[];
};

const frame = (width: number, height: number, colors: Colors): Style => ({
  display: "flex",
  boxSizing: "border-box",
  width,
  height,
  backgroundColor: colors.background,
  color: colors.text,
  fontFamily: "body",
});

const storyEl = (card: Prepared) =>
  el(
    "div",
    {
      ...frame(1080, 1920, card.colors),
      flexDirection: "column",
      justifyContent: "center",
      gap: 32,
      padding: "250px 72px",
    },
    [
      el(
        "div",
        { display: "flex", width: 936, fontFamily: "heading", fontSize: 64 },
        card.headline
      ),
      el(
        "div",
        { display: "flex", width: 936, justifyContent: "center" },
        gridEl(card.tiles, 750, card.colors)
      ),
      bylineEl(card.name, card.address, card.avatar),
    ]
  );

const ogEl = (card: Prepared) =>
  el("div", { ...frame(1200, 630, card.colors), padding: 30 }, [
    el(
      "div",
      {
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        boxSizing: "border-box",
        width: 650,
        padding: 30,
      },
      [
        el(
          "div",
          { display: "flex", fontFamily: "heading", fontSize: 56 },
          card.headline
        ),
        bylineEl(card.name, card.address, card.avatar),
      ]
    ),
    el(
      "div",
      {
        display: "flex",
        width: 490,
        alignItems: "center",
        justifyContent: "center",
      },
      gridEl(card.tiles, 427, card.colors)
    ),
  ]);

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
    avatar: avatar && (await asDataUri(avatar)),
    tiles: await Promise.all(
      tiles.slice(0, MAX_IMAGE_TILES).map(async ({ image, label }) => ({
        label,
        src: image && (await asDataUri(image)),
      }))
    ),
  };
  const [story, og] = await Promise.all([
    toPng(storyEl(prepared), 1080, 1920, fonts),
    toPng(ogEl(prepared), 1200, 630, fonts),
  ]);
  return { story, og };
};
