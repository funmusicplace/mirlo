import { useQuery } from "@tanstack/react-query";
import TrackgroupGrid from "components/common/TrackgroupGrid";
import ArtistMerchListItem from "components/Merch/ArtistMerchListItem";
import { queryPublicFundraisers } from "queries/fundraisers";
import { queryMerchList } from "queries/merch";
import React from "react";
import { useTranslation } from "react-i18next";

import FundraiserSearchCard from "./FundraiserSearchCard";
import SearchSection from "./SearchSection";

const MerchAndFundraiserResults: React.FC<{ search: string | null }> = ({
  search,
}) => {
  const { t } = useTranslation("translation", { keyPrefix: "releases" });
  const term = search ?? undefined;

  const { data: merch, isPending: isLoadingMerch } = useQuery(
    queryMerchList({ title: term, take: 20 })
  );
  const { data: fundraisers, isPending: isLoadingFundraisers } = useQuery(
    queryPublicFundraisers({ name: term, take: 20 })
  );

  return (
    <>
      <SearchSection
        heading={search ? t("merchForSearch", { search }) : t("recentMerch")}
        isLoading={isLoadingMerch}
        isEmpty={!merch?.results.length}
        emptyMessage={t("noMerchFound")}
      >
        <TrackgroupGrid gridNumber="4" as="ul">
          {merch?.results.map((item) => (
            <ArtistMerchListItem
              key={item.id}
              merch={item}
              as="li"
              headingLevel="h3"
            />
          ))}
        </TrackgroupGrid>
      </SearchSection>
      <SearchSection
        heading={
          search
            ? t("fundraisersForSearch", { search })
            : t("activeFundraisers")
        }
        isLoading={isLoadingFundraisers}
        isEmpty={!fundraisers?.results.length}
        emptyMessage={t("noFundraisersFound")}
      >
        <TrackgroupGrid gridNumber="4" as="ul">
          {fundraisers?.results.map((fundraiser) => (
            <FundraiserSearchCard key={fundraiser.id} fundraiser={fundraiser} />
          ))}
        </TrackgroupGrid>
      </SearchSection>
    </>
  );
};

export default MerchAndFundraiserResults;
