import { useQuery } from "@tanstack/react-query";
import TrackGroupPills from "components/TrackGroup/TrackGroupPills";
import { queryTags } from "queries/tags";
import React from "react";
import { useTranslation } from "react-i18next";

import SearchSection from "./SearchSection";

const TagResults: React.FC<{ search: string | null }> = ({ search }) => {
  const { t } = useTranslation("translation", { keyPrefix: "releases" });
  const { data, isPending } = useQuery(
    queryTags({ orderBy: "count", tag: search ?? undefined, take: 20 })
  );

  return (
    <SearchSection
      heading={search ? t("tagSearchResults", { search }) : t("tags")}
      isLoading={isPending}
      isEmpty={!data?.results.length}
      emptyMessage={t("noTagsFound")}
      emptyAction={{ to: "/tags", label: t("browseTags") }}
    >
      <TrackGroupPills tags={data?.results.map((tag) => tag.tag)} />
    </SearchSection>
  );
};

export default TagResults;
