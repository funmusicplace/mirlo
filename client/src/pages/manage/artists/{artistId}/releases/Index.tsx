import { useQuery } from "@tanstack/react-query";
import LoadingBlocks from "components/Artist/LoadingBlocks";
import ArtistFilter from "components/common/ArtistFilter";
import SectionActionsMenu, {
  SectionAction,
  SectionActionButtons,
} from "components/common/SectionActionsMenu";
import SectionActionStrip from "components/common/SectionActionStrip";
import Tooltip from "components/common/Tooltip";
import ManageArtistAlbumRow, {
  albumCellDivider,
  albumRowSubgrid,
  albumTableGrid,
  albumTableGridWithArtist,
} from "components/ManageArtist/ManageArtistAlbumRow";
import { ManageSectionWrapper } from "components/ManageArtist/ManageSectionWrapper";
import { useCreateNewAlbum } from "components/ManageArtist/NewAlbumButton";
import SetEntireCataloguePrice from "components/ManageArtist/SetEntireCataloguePrice";
import { queryArtist, queryManagedArtistTrackGroups } from "queries";
import React from "react";
import { useTranslation } from "react-i18next";
import { FaPlus, FaTag, FaTags } from "react-icons/fa";
import { MdOutlineDownloadForOffline } from "react-icons/md";
import { useParams } from "react-router-dom";

const ManageArtistAlbumsTable: React.FC<{
  releases: TrackGroup[];
  showArtist?: boolean;
}> = ({ releases, showArtist }) => {
  const { t } = useTranslation("translation", {
    keyPrefix: "artistAlbumsTable",
  });

  return (
    <div
      className={`flex flex-col gap-3 md:gap-0 text-xs md:divide-y-1 md:divide-(--mi-tint-color) md:border md:border-(--mi-tint-x-color) ${
        showArtist ? albumTableGridWithArtist : albumTableGrid
      }`}
    >
      <div className={`hidden md:block ${albumRowSubgrid}`}>
        <div className="truncate">{t("title")}</div>
        {showArtist && (
          <div className={`text-center truncate ${albumCellDivider}`}>
            {t("artist")}
          </div>
        )}
        <div className={`text-center truncate ${albumCellDivider}`}>
          {t("publishedAt")}
        </div>
        <div className={`text-center truncate ${albumCellDivider}`}>
          {t("releaseDate")}
        </div>
        <div className={`text-center truncate ${albumCellDivider}`}>
          {t("tracks")}
        </div>
        <div className={`text-center truncate ${albumCellDivider}`}>
          {t("catalogNumber")}
        </div>
        <div className={`text-center truncate ${albumCellDivider}`}>
          {t("price")}
        </div>
        <div className={`text-center truncate ${albumCellDivider}`}>
          {t("visibility")}
        </div>
        <div className={`text-center truncate ${albumCellDivider}`}>
          <Tooltip hoverText={t("managingPaymentsTooltip")}>
            {t("managingPayments")}
          </Tooltip>
        </div>
        <div aria-label="actions" className={albumCellDivider} />
      </div>

      {releases.map((release) => (
        <ManageArtistAlbumRow
          key={release.id}
          release={release}
          showArtist={showArtist}
        />
      ))}
    </div>
  );
};

const ReleasesSection: React.FC<{
  title: string;
  description?: string;
  releases: TrackGroup[];
  showArtist?: boolean;
  filter?: React.ReactNode;
}> = ({ title, description, releases, showArtist, filter }) => {
  const { t } = useTranslation("translation", { keyPrefix: "manageArtist" });

  if (releases.length === 0 && !filter) return null;
  return (
    <div className="flex gap-2 flex-col">
      <h3>
        {t("headingWithCount", { heading: title, count: releases.length })}
      </h3>
      {description && (
        <p className="text-sm text-(--mi-secondary-text-color) mb-1">
          {description}
        </p>
      )}
      {filter}
      <ManageArtistAlbumsTable releases={releases} showArtist={showArtist} />
    </div>
  );
};

const Index: React.FC<{}> = () => {
  const { t } = useTranslation("translation", { keyPrefix: "manageArtist" });

  const { artistId } = useParams();
  const { t: tRoot } = useTranslation();
  const [isCataloguePriceOpen, setIsCataloguePriceOpen] = React.useState(false);
  const { createNewAlbum, isPending: isCreatingAlbum } = useCreateNewAlbum(
    Number(artistId)
  );
  const { data: artist, isLoading } = useQuery(
    queryArtist({ artistSlug: artistId ?? "" })
  );

  const { data: trackGroups, isLoading: isLoadingTrackGroups } = useQuery(
    queryManagedArtistTrackGroups({ artistId: Number(artistId) })
  );

  const { data: labelTrackGroups } = useQuery(
    queryManagedArtistTrackGroups({
      artistId: artist?.type === "LABEL" ? Number(artistId) : undefined,
      includeLabelReleases: true,
    })
  );

  const isPublished = (album: TrackGroup) =>
    !!album.publishedAt && new Date(album.publishedAt) < new Date();

  const publishedReleases = trackGroups?.results.filter(isPublished) ?? [];
  const unpublishedReleases =
    trackGroups?.results.filter((a) => !isPublished(a)) ?? [];

  const labelReleases =
    labelTrackGroups?.results.filter(
      (a) => a.artist?.id !== Number(artistId)
    ) ?? [];

  const [unpublishedLabelArtistFilter, setUnpublishedLabelArtistFilter] =
    React.useState<number | null>(null);
  const [publishedLabelArtistFilter, setPublishedLabelArtistFilter] =
    React.useState<number | null>(null);

  const labelArtists = React.useMemo(() => {
    const map = new Map<number, Artist>();
    for (const r of labelReleases) {
      if (r.artist && !map.has(r.artist.id)) {
        map.set(r.artist.id, r.artist);
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
  }, [labelReleases]);

  const matchesArtistFilter = (r: TrackGroup, filter: number | null) =>
    filter == null || r.artist?.id === filter;

  const publishedLabelReleases = labelReleases.filter(
    (r) => isPublished(r) && matchesArtistFilter(r, publishedLabelArtistFilter)
  );
  const unpublishedLabelReleases = labelReleases.filter(
    (r) =>
      !isPublished(r) && matchesArtistFilter(r, unpublishedLabelArtistFilter)
  );

  const releaseActions: SectionAction[] = [
    {
      key: "cataloguePrice",
      label: t("setEntireCataloguePrice"),
      icon: <FaTag />,
      onClick: () => setIsCataloguePriceOpen(true),
    },
    {
      key: "bulkPricing",
      label: t("bulkPricing"),
      icon: <FaTags />,
      to: `/manage/artists/${artistId}/pricing`,
    },
    {
      key: "promoCodes",
      label: t("downloadCodes"),
      icon: <MdOutlineDownloadForOffline />,
      to: `/manage/artists/${artistId}/releases/promo-codes`,
    },
    {
      key: "addAlbum",
      label: tRoot("artist.addNewAlbum"),
      icon: <FaPlus />,
      onClick: createNewAlbum,
      isLoading: isCreatingAlbum,
    },
  ];

  return (
    <ManageSectionWrapper>
      <SectionActionStrip>
        <div className="flex items-center gap-2 max-md:hidden">
          <SectionActionButtons actions={releaseActions} />
        </div>
        <div className="md:hidden">
          <SectionActionsMenu
            label={t("releaseOptions")}
            actions={releaseActions}
          />
        </div>
      </SectionActionStrip>
      <SetEntireCataloguePrice
        open={isCataloguePriceOpen}
        onClose={() => setIsCataloguePriceOpen(false)}
      />
      {trackGroups?.results.length === 0 && !isLoadingTrackGroups && (
        <div>{t("noAlbumsYet")}</div>
      )}

      <div className="flex flex-col gap-6">
        {isLoading && <LoadingBlocks />}
        <ReleasesSection
          title={t(
            artist?.type === "LABEL"
              ? "unpublishedLabelOwnReleases"
              : "unpublishedReleases"
          )}
          releases={unpublishedReleases}
        />
        <ReleasesSection
          title={t(
            artist?.type === "LABEL"
              ? "publishedLabelOwnReleases"
              : "publishedReleases"
          )}
          releases={publishedReleases}
        />
        {artist?.type === "LABEL" && (
          <>
            <ReleasesSection
              title={t("unpublishedLabelReleases")}
              description={t("labelReleasesDescription")}
              releases={unpublishedLabelReleases}
              showArtist
              filter={
                labelArtists.length > 0 ? (
                  <ArtistFilter
                    artists={labelArtists}
                    selectedArtistId={unpublishedLabelArtistFilter}
                    onChange={setUnpublishedLabelArtistFilter}
                  />
                ) : undefined
              }
            />
            <ReleasesSection
              title={t("labelReleases")}
              description={t("labelReleasesDescription")}
              releases={publishedLabelReleases}
              showArtist
              filter={
                labelArtists.length > 0 ? (
                  <ArtistFilter
                    artists={labelArtists}
                    selectedArtistId={publishedLabelArtistFilter}
                    onChange={setPublishedLabelArtistFilter}
                  />
                ) : undefined
              }
            />
          </>
        )}
      </div>
    </ManageSectionWrapper>
  );
};

export default Index;
