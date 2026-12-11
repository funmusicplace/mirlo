import { DndContext } from "@dnd-kit/core";
import { SortableContext } from "@dnd-kit/sortable";
import SortableGridItem from "components/common/SortableGridItem";
import React from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { getArtistUrl, getReleaseUrl } from "utils/artist";
import { GRID_HEIGHT_TO_WIDTH, heightOf } from "utils/layoutGrid";
import useSortableIds from "utils/useSortableIds";

type Tile = { id: number; to: string; src?: string; label: string };

const useTiles = (grid: YearGrid): Tile[] => {
  const { t } = useTranslation("translation", { keyPrefix: "yearGrid" });
  if (grid.kind === "ARTISTS") {
    return grid.items.map((artist) => ({
      id: artist.id,
      to: getArtistUrl(artist),
      src: artist.avatar?.sizes?.[600],
      label: artist.name,
    }));
  }
  return grid.items.map((release) => ({
    id: release.id,
    to: getReleaseUrl(release.artist, release),
    src: release.cover?.sizes?.[600],
    label: t("releaseAlt", {
      title: release.title,
      artist: release.artist?.name,
    }),
  }));
};

const tileClass =
  "flex h-full w-full items-center justify-center overflow-hidden bg-(--mi-tint-x-color) text-center text-(--mi-text-color)! no-underline!";

const TileCell: React.FC<{ perRow: number; children: React.ReactNode }> = ({
  perRow,
  children,
}) => (
  <li
    className="aspect-square p-[0.75cqw]"
    style={{ width: `${100 / perRow}%` }}
  >
    {children}
  </li>
);

const TileContent: React.FC<{ tile: Tile; isLinked: boolean }> = ({
  tile,
  isLinked,
}) => {
  const content = tile.src ? (
    <img
      src={tile.src}
      alt={tile.label}
      loading="lazy"
      decoding="async"
      className="h-full w-full object-cover"
    />
  ) : (
    <span className="line-clamp-3 p-[4%] text-[4cqw] leading-tight">
      {tile.label}
    </span>
  );
  return isLinked ? (
    <Link to={tile.to} className={tileClass}>
      {content}
    </Link>
  ) : (
    <div className={tileClass}>{content}</div>
  );
};

const SortableTiles: React.FC<{
  tiles: Tile[];
  perRow: number[];
  isLinked: boolean;
  onReorder: (ids: number[]) => void;
}> = ({ tiles, perRow, isLinked, onReorder }) => {
  const { t } = useTranslation("translation", { keyPrefix: "yearGrid" });
  const ids = tiles.map((tile) => tile.id);
  const { sensors, onDragEnd } = useSortableIds(ids, onReorder);

  return (
    <DndContext sensors={sensors} onDragEnd={onDragEnd}>
      <SortableContext items={ids}>
        {tiles.map((tile, index) => (
          <TileCell key={tile.id} perRow={perRow[index]}>
            <SortableGridItem
              id={tile.id}
              showHandle
              handleLabel={t("move", { name: tile.label })}
              className="h-full w-full"
            >
              <TileContent tile={tile} isLinked={isLinked} />
            </SortableGridItem>
          </TileCell>
        ))}
      </SortableContext>
    </DndContext>
  );
};

const YearGridCard: React.FC<{
  grid: YearGrid;
  profile: Pick<Artist, "name" | "urlSlug" | "id" | "avatar">;
  className?: string;
  isLinked?: boolean;
  isWideOnLarge?: boolean;
  onReorder?: (ids: number[]) => void;
}> = ({
  grid,
  profile,
  className,
  isLinked = true,
  isWideOnLarge = false,
  onReorder,
}) => {
  const { t } = useTranslation("translation", { keyPrefix: "yearGrid" });
  const tiles = useTiles(grid);

  const height = heightOf(grid.rows);
  const width =
    height > GRID_HEIGHT_TO_WIDTH ? GRID_HEIGHT_TO_WIDTH / height : 1;
  const perRow = grid.rows.flatMap((count) => Array(count).fill(count));
  const wide = (classes: string) => (isWideOnLarge ? classes : "");

  return (
    <figure
      className={`@container m-0 flex aspect-9/16 flex-col overflow-hidden bg-(--mi-background-color) text-(--mi-text-color) ${wide("lg:aspect-40/21 lg:flex-row lg:gap-[3cqw] lg:p-[2.5cqw]")} ${className ?? ""}`}
    >
      <figcaption
        className={`flex h-1/4 flex-col justify-center gap-[2cqw] px-[6cqw] ${wide("lg:h-full lg:min-w-0 lg:flex-1 lg:justify-start lg:px-0")}`}
      >
        <p
          className={`m-0 text-[8cqw] font-bold leading-tight wrap-break-word ${wide("lg:text-[4.7cqw]")}`}
        >
          {grid.headline || t("defaultHeadline", { year: grid.year })}
        </p>
        <p
          className={`m-0 flex items-center gap-[2cqw] text-[4cqw] opacity-80 ${wide("lg:order-last lg:mt-auto lg:text-[2.5cqw]")}`}
        >
          {profile.avatar?.sizes?.[120] && (
            <img
              src={profile.avatar.sizes[120]}
              alt=""
              className={`h-[7cqw] w-[7cqw] rounded-full object-cover ${wide("lg:h-[5cqw] lg:w-[5cqw]")}`}
            />
          )}
          {profile.name}
        </p>
        {grid.description && (
          <p
            className={`m-0 line-clamp-4 text-[3.2cqw] leading-snug wrap-break-word ${wide("lg:line-clamp-6 lg:text-[2.3cqw]")}`}
          >
            {grid.description}
          </p>
        )}
      </figcaption>
      <div
        className={`flex h-3/4 items-center justify-center ${wide("lg:h-full lg:shrink-0")}`}
      >
        <ul
          className={`m-0 flex list-none flex-wrap p-[0.75cqw] ${wide("lg:h-full lg:w-auto! lg:aspect-(--grid-aspect)")}`}
          style={
            {
              width: `${width * 100}%`,
              "--grid-aspect": 1 / height,
            } as React.CSSProperties
          }
        >
          {onReorder ? (
            <SortableTiles
              tiles={tiles}
              perRow={perRow}
              isLinked={isLinked}
              onReorder={onReorder}
            />
          ) : (
            tiles.map((tile, index) => (
              <TileCell key={tile.id} perRow={perRow[index]}>
                <TileContent tile={tile} isLinked={isLinked} />
              </TileCell>
            ))
          )}
        </ul>
      </div>
    </figure>
  );
};

export default YearGridCard;
