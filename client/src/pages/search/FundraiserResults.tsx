import { useQuery } from "@tanstack/react-query";
import TrackgroupGrid from "components/common/TrackgroupGrid";
import { queryPublicFundraisers } from "queries/fundraisers";
import React from "react";
import { useTranslation } from "react-i18next";

import FundraiserSearchCard from "./FundraiserSearchCard";
import SearchSection from "./SearchSection";

const FundraiserResults: React.FC<{ search: string | null }> = ({ search }) => {
  const { t } = useTranslation("translation", { keyPrefix: "releases" });
  const { data, isPending } = useQuery(
    queryPublicFundraisers({ name: search ?? undefined, take: 20 })
  );

  return (
    <SearchSection
      heading={
        search ? t("fundraisersForSearch", { search }) : t("activeFundraisers")
      }
      isLoading={isPending}
      isEmpty={!data?.results.length}
      emptyMessage={t("noFundraisersFound")}
    >
      <TrackgroupGrid gridNumber="4" as="ul">
        {data?.results.map((fundraiser) => (
          <FundraiserSearchCard key={fundraiser.id} fundraiser={fundraiser} />
        ))}
      </TrackgroupGrid>
    </SearchSection>
  );
};

export default FundraiserResults;
