import { useQuery } from "@tanstack/react-query";
import TrackgroupGrid from "components/common/TrackgroupGrid";
import ArtistMerchListItem from "components/Merch/ArtistMerchListItem";
import { queryMerchList } from "queries/merch";
import React from "react";
import { useTranslation } from "react-i18next";

import SearchSection from "./SearchSection";

const MerchResults: React.FC<{ search: string | null }> = ({ search }) => {
  const { t } = useTranslation("translation", { keyPrefix: "releases" });
  const { data, isPending } = useQuery(
    queryMerchList({ title: search ?? undefined, take: 20 })
  );

  return (
    <SearchSection
      heading={search ? t("merchForSearch", { search }) : t("recentMerch")}
      isLoading={isPending}
      isEmpty={!data?.results.length}
      emptyMessage={t("noMerchFound")}
    >
      <TrackgroupGrid gridNumber="4" as="ul">
        {data?.results.map((item) => (
          <ArtistMerchListItem
            key={item.id}
            merch={item}
            as="li"
            headingLevel="h3"
          />
        ))}
      </TrackgroupGrid>
    </SearchSection>
  );
};

export default MerchResults;
