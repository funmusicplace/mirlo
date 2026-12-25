import { useQuery } from "@tanstack/react-query";
import TrackCard from "components/common/TrackCard";
import TrackgroupGrid from "components/common/TrackgroupGrid";
import { queryTracks } from "queries/tracks";
import React from "react";
import { useTranslation } from "react-i18next";

import SearchSection from "./SearchSection";

const TrackResults: React.FC<{ search: string | null }> = ({ search }) => {
  const { t } = useTranslation("translation", { keyPrefix: "releases" });
  const { data, isPending } = useQuery(
    queryTracks({ title: search ?? undefined, take: 20 })
  );

  return (
    <SearchSection
      heading={search ? t("tracksForSearch", { search }) : t("recentTracks")}
      isLoading={isPending}
      isEmpty={!data?.results.length}
      emptyMessage={t("noTracksFound")}
      emptyAction={{ to: "/releases", label: t("viewAllReleases") }}
    >
      <TrackgroupGrid gridNumber="4" as="ul">
        {data?.results.map((track) => (
          <TrackCard
            track={track}
            key={track.id}
            as="li"
            showArtist
            headingLevel="h3"
          />
        ))}
      </TrackgroupGrid>
    </SearchSection>
  );
};

export default TrackResults;
