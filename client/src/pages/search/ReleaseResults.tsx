import { useQuery } from "@tanstack/react-query";
import ReleaseCard from "components/common/ReleaseCard";
import TrackgroupGrid from "components/common/TrackgroupGrid";
import { queryTrackGroups, TrackGroupQueryOptions } from "queries";
import React from "react";
import { useTranslation } from "react-i18next";
import usePagination from "utils/usePagination";

import SearchSection from "./SearchSection";

const ReleaseResults: React.FC<{
  search: string | null;
  tag: string | null;
  license: TrackGroupQueryOptions["license"] | null;
  limit: number;
}> = ({ search, tag, license, limit }) => {
  const { t } = useTranslation("translation", { keyPrefix: "releases" });
  const { page } = usePagination({ pageSize: limit });
  const { data, isPending } = useQuery(
    queryTrackGroups({
      skip: limit * page,
      take: limit,
      tag: tag || undefined,
      title: search ?? undefined,
      license: license || undefined,
    })
  );

  return (
    <SearchSection
      heading={
        search ? t("releasesForSearch", { search }) : t("recentReleases")
      }
      isLoading={isPending}
      isEmpty={!data?.results.length}
      emptyMessage={t("noReleasesFound")}
      emptyAction={{ to: "/releases", label: t("viewAllReleases") }}
    >
      <TrackgroupGrid gridNumber="4" as="ul">
        {data?.results.map((trackGroup) => (
          <ReleaseCard
            key={trackGroup.id}
            trackGroup={trackGroup}
            as="li"
            showArtist
            headingLevel="h3"
          />
        ))}
      </TrackgroupGrid>
    </SearchSection>
  );
};

export default ReleaseResults;
