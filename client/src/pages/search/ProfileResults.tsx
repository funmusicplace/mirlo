import { useQuery } from "@tanstack/react-query";
import ArtistSquare from "components/Artist/ArtistSquare";
import TrackgroupGrid from "components/common/TrackgroupGrid";
import { queryArtists } from "queries";
import React from "react";
import { useTranslation } from "react-i18next";

import SearchSection from "./SearchSection";

const ProfileResults: React.FC<{
  search: string | null;
  isLabel: boolean;
  hasSubscriptions: boolean;
  hasFundraiser: boolean;
}> = ({ search, isLabel, hasSubscriptions, hasFundraiser }) => {
  const { t } = useTranslation("translation", { keyPrefix: "releases" });
  const { data, isPending } = useQuery(
    queryArtists({
      name: search ?? undefined,
      isLabel,
      take: 20,
      hasSubscriptions,
      hasFundraiser,
    })
  );
  const text = isLabel
    ? {
        forSearch: "labelsForSearch",
        all: "labels",
        empty: "noLabelsFound",
        viewAll: "viewAllLabels",
        to: "/artists?isLabel=true",
      }
    : {
        forSearch: "artistsForSearch",
        all: "artists",
        empty: "noArtistsFound",
        viewAll: "viewAllArtists",
        to: "/artists",
      };

  return (
    <SearchSection
      heading={search ? t(text.forSearch, { search }) : t(text.all)}
      isLoading={isPending}
      isEmpty={!data?.results.length}
      emptyMessage={t(text.empty)}
      emptyAction={{ to: text.to, label: t(text.viewAll) }}
    >
      <TrackgroupGrid gridNumber="4">
        {data?.results.map((profile) => (
          <ArtistSquare key={profile.id} artist={profile} />
        ))}
      </TrackgroupGrid>
    </SearchSection>
  );
};

export default ProfileResults;
