import { css } from "@emotion/css";
import { useQuery } from "@tanstack/react-query";
import Box from "components/common/Box";
import ReleaseCard from "components/common/ReleaseCard";
import TrackCard from "components/common/TrackCard";
import TrackgroupGrid from "components/common/TrackgroupGrid";
import WidthContainer from "components/common/WidthContainer";
import ArtistMerchListItem from "components/Merch/ArtistMerchListItem";
import FilterGroup from "components/Profile/UserNotificationFeed/FilterGroup";
import { queryUserWishlist } from "queries";
import React from "react";
import { useTranslation } from "react-i18next";
import { useAuthContext } from "state/AuthContext";
import { isSingleTrackRelease } from "utils/tracks";

type Filter = "all" | "albums" | "tracks" | "merch";

type WishlistItem =
  | {
      kind: "album";
      key: string;
      trackGroup: TrackGroup;
    }
  | {
      kind: "track";
      key: string;
      trackGroup: TrackGroup;
      track: Track;
    }
  | {
      kind: "merch";
      key: string;
      merch: Merch;
    };

function Index() {
  const { user } = useAuthContext();
  const userId = user?.id;
  const { t } = useTranslation("translation", { keyPrefix: "profile" });

  const [filter, setFilter] = React.useState<Filter>("all");
  const { data: wishlist } = useQuery(queryUserWishlist(userId));

  const items = React.useMemo<WishlistItem[]>(
    () =>
      (wishlist ?? []).flatMap((w): WishlistItem[] => {
        if (w.trackGroup) {
          return [
            {
              kind: "album",
              key: `album-${w.trackGroup.id}`,
              trackGroup: w.trackGroup,
            },
          ];
        }
        if (w.track) {
          return [
            {
              kind: "track",
              key: `track-${w.track.id}`,
              trackGroup: { ...w.track.trackGroup, tracks: [w.track] },
              track: w.track,
            },
          ];
        }
        if (w.merch) {
          return [
            { kind: "merch", key: `merch-${w.merch.id}`, merch: w.merch },
          ];
        }
        return [];
      }),
    [wishlist]
  );

  const filtered = React.useMemo(() => {
    if (filter === "albums") return items.filter((i) => i.kind === "album");
    if (filter === "tracks") {
      return items.filter(
        (i) =>
          i.kind === "track" ||
          (i.kind === "album" && isSingleTrackRelease(i.trackGroup))
      );
    }
    if (filter === "merch") return items.filter((i) => i.kind === "merch");
    return items;
  }, [items, filter]);

  if (!user) {
    return null;
  }

  return (
    <div
      className={css`
        padding: var(--mi-side-paddings-xsmall);
      `}
    >
      <WidthContainer variant="big" justify="center">
        <h1>{t("yourWishlist")}</h1>
        <FilterGroup
          legend={t("wishlistFilterLegend")}
          name="wishlist-filter"
          options={[
            { value: "all", label: t("wishlistFilterAll") },
            { value: "albums", label: t("wishlistFilterAlbums") },
            { value: "tracks", label: t("wishlistFilterTracks") },
            { value: "merch", label: t("wishlistFilterMerch") },
          ]}
          value={filter}
          onChange={(value) => setFilter(value as Filter)}
        />
        <div
          className={css`
            display: flex;
            width: 100%;
            flex-direction: row;
            flex-wrap: wrap;
          `}
        >
          {filtered.length === 0 && <Box>{t("wishlistEmpty")}</Box>}
          <TrackgroupGrid gridNumber="6">
            {filtered.map((item) => {
              if (item.kind === "album") {
                return (
                  <ReleaseCard
                    key={item.key}
                    trackGroup={item.trackGroup}
                    showArtist
                    headingLevel="h2"
                  />
                );
              }
              if (item.kind === "merch") {
                return (
                  <ArtistMerchListItem key={item.key} merch={item.merch} />
                );
              }
              return (
                <TrackCard
                  key={item.key}
                  track={{ ...item.track, trackGroup: item.trackGroup }}
                  showTrackWishlist
                  showArtist
                  headingLevel="h2"
                />
              );
            })}
          </TrackgroupGrid>
        </div>
      </WidthContainer>
    </div>
  );
}

export default Index;
