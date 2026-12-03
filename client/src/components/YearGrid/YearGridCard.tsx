import React from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { getArtistUrl, getReleaseUrl } from "utils/artist";

const GRID_HEIGHT_TO_WIDTH = 4 / 3;

type Tile = { key: number; to: string; src?: string; label: string };

const useTiles = (grid: YearGrid): Tile[] => {
  const { t } = useTranslation("translation", { keyPrefix: "yearGrid" });
  if (grid.kind === "ARTISTS") {
    return grid.items.map((artist) => ({
      key: artist.id,
      to: getArtistUrl(artist),
      src: artist.avatar?.sizes?.[600],
      label: artist.name,
    }));
  }
  return grid.items.map((release) => ({
    key: release.id,
    to: getReleaseUrl(release.artist, release),
    src: release.cover?.sizes?.[600],
    label: t("releaseAlt", {
      title: release.title,
      artist: release.artist?.name,
    }),
  }));
};

const YearGridTile: React.FC<{ tile: Tile; perRow: number }> = ({
  tile,
  perRow,
}) => (
  <li
    className="aspect-square p-[0.75cqw]"
    style={{ width: `${100 / perRow}%` }}
  >
    <Link
      to={tile.to}
      className="flex h-full w-full items-center justify-center overflow-hidden bg-(--mi-tint-x-color) text-center text-(--mi-text-color)! no-underline!"
    >
      {tile.src ? (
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
      )}
    </Link>
  </li>
);

const YearGridCard: React.FC<{
  grid: YearGrid;
  profile: Pick<Artist, "name" | "urlSlug" | "id" | "avatar">;
  className?: string;
}> = ({ grid, profile, className }) => {
  const { t } = useTranslation("translation", { keyPrefix: "yearGrid" });
  const tiles = useTiles(grid);

  const height = grid.rows.reduce((total, count) => total + 1 / count, 0);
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
      </figcaption>
      <div className="flex h-3/4 items-center justify-center">
        <ul
          className="m-0 flex list-none flex-wrap p-[0.75cqw]"
          style={{ width: `${width * 100}%` }}
        >
          {tiles.map((tile, index) => (
            <YearGridTile key={tile.key} tile={tile} perRow={perRow[index]} />
          ))}
        </ul>
      </div>
    </figure>
  );
};

export default YearGridCard;
