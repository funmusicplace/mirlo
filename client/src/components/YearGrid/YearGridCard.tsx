import { DndContext } from "@dnd-kit/core";
import { SortableContext } from "@dnd-kit/sortable";
import SortableGridItem from "components/common/SortableGridItem";
import React from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { getArtistUrl, getReleaseUrl } from "utils/artist";
import { GRID_HEIGHT_TO_WIDTH, heightOf } from "utils/layoutGrid";
import useSortableReorder from "utils/useSortableReorder";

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

const YearGridTile: React.FC<{
  tile: Tile;
  perRow: number;
  isLinked: boolean;
  isSortable?: boolean;
}> = ({ tile, perRow, isLinked, isSortable }) => {
  const { t } = useTranslation("translation", { keyPrefix: "yearGrid" });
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
  return (
    <li
      className="aspect-square p-[0.75cqw]"
      style={{ width: `${100 / perRow}%` }}
    >
      {isSortable && (
        <SortableGridItem
          id={tile.id}
          dragWholeItem
          handleLabel={t("move", { name: tile.label })}
          className="h-full w-full cursor-grab touch-none"
        >
          <div className={tileClass}>{content}</div>
        </SortableGridItem>
      )}
      {!isSortable && isLinked && (
        <Link to={tile.to} className={tileClass}>
          {content}
        </Link>
      )}
      {!isSortable && !isLinked && <div className={tileClass}>{content}</div>}
    </li>
  );
};

const SortableTiles: React.FC<{
  tiles: Tile[];
  perRow: number[];
  onReorder: (ids: number[]) => void;
}> = ({ tiles, perRow, onReorder }) => {
  const {
    items = [],
    sensors,
    onDragEnd,
  } = useSortableReorder(tiles, async (ids) => onReorder(ids));

  return (
    <DndContext sensors={sensors} onDragEnd={onDragEnd}>
      <SortableContext items={items}>
        {items.map((tile, index) => (
          <YearGridTile
            key={tile.id}
            tile={tile}
            perRow={perRow[index]}
            isLinked={false}
            isSortable
          />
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
  onReorder?: (ids: number[]) => void;
}> = ({ grid, profile, className, isLinked = true, onReorder }) => {
  const { t } = useTranslation("translation", { keyPrefix: "yearGrid" });
  const tiles = useTiles(grid);

  const height = heightOf(grid.rows);
  const width =
    height > GRID_HEIGHT_TO_WIDTH ? GRID_HEIGHT_TO_WIDTH / height : 1;
  const perRow = grid.rows.flatMap((count) => Array(count).fill(count));

  return (
    <figure
      className={`@container m-0 flex aspect-9/16 flex-col overflow-hidden bg-(--mi-background-color) text-(--mi-text-color) ${className ?? ""}`}
    >
      <figcaption className="flex h-1/4 flex-col justify-center gap-[2cqw] px-[6cqw]">
        <p className="m-0 text-[8cqw] font-bold leading-tight wrap-break-word">
          {grid.headline || t("defaultHeadline", { year: grid.year })}
        </p>
        <p className="m-0 flex items-center gap-[2cqw] text-[4cqw] opacity-80">
          {profile.avatar?.sizes?.[120] && (
            <img
              src={profile.avatar.sizes[120]}
              alt=""
              className="h-[7cqw] w-[7cqw] rounded-full object-cover"
            />
          )}
          {profile.name}
        </p>
        {grid.description && (
          <p className="m-0 line-clamp-4 text-[3.2cqw] leading-snug wrap-break-word">
            {grid.description}
          </p>
        )}
      </figcaption>
      <div className="flex h-3/4 items-center justify-center">
        <ul
          className="m-0 flex list-none flex-wrap p-[0.75cqw]"
          style={{ width: `${width * 100}%` }}
        >
          {onReorder ? (
            <SortableTiles
              tiles={tiles}
              perRow={perRow}
              onReorder={onReorder}
            />
          ) : (
            tiles.map((tile, index) => (
              <YearGridTile
                key={tile.id}
                tile={tile}
                perRow={perRow[index]}
                isLinked={isLinked}
              />
            ))
          )}
        </ul>
      </div>
    </figure>
  );
};

export default YearGridCard;
