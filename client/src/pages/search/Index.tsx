import {
  filtersProfiles,
  ProfileFilter,
  profileFlags,
  SearchKind,
  useSearchFilterOptions,
} from "components/common/CommandSearch/searchFilters";
import WidthContainer from "components/common/WidthContainer";
import FilterGroup from "components/Profile/UserNotificationFeed/FilterGroup";
import { TrackGroupQueryOptions } from "queries";
import React from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";

import FundraiserResults from "./FundraiserResults";
import MerchResults from "./MerchResults";
import ProfileResults from "./ProfileResults";
import ReleaseResults from "./ReleaseResults";
import TagResults from "./TagResults";
import TrackResults from "./TrackResults";

const pageSize = 40;

const Index: React.FC<{ limit?: number }> = ({ limit = pageSize }) => {
  const [params, setParams] = useSearchParams();
  const { t } = useTranslation("translation", { keyPrefix: "releases" });
  const filterOptions = useSearchFilterOptions();
  const search = params.get("search");
  const kind = (params.get("kind") ?? "all") as SearchKind;
  const profile = (params.get("profile") ?? "any") as ProfileFilter;
  const flags = profileFlags(kind, profile);
  const shows = (section: SearchKind) => kind === "all" || kind === section;

  const setParam = (name: string, value: string, fallback: string) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (value === fallback) {
        next.delete(name);
      } else {
        next.set(name, value);
      }
      return next;
    });

  return (
    <div className="py-8 bg-(--mi-background-color)">
      <WidthContainer variant="big">
        <h1 className="m-(--mi-side-paddings-xsmall)">
          {t("searchResults", { search })}
        </h1>
        <div className="flex flex-col gap-1.5 m-(--mi-side-paddings-xsmall)">
          <FilterGroup
            legend={filterOptions.kindLabel}
            name="search-kind"
            options={filterOptions.kindOptions}
            value={kind}
            onChange={(value) => setParam("kind", value, "all")}
            noMargin
          />
          {filtersProfiles(kind) && (
            <FilterGroup
              legend={filterOptions.profileLabel}
              name="search-profile"
              options={filterOptions.profileOptions}
              value={profile}
              onChange={(value) => setParam("profile", value, "any")}
              noMargin
            />
          )}
        </div>
      </WidthContainer>
      {kind === "all" && <TagResults search={search} />}
      {shows("artist") && (
        <ProfileResults search={search} isLabel={false} {...flags} />
      )}
      {shows("trackGroup") && (
        <ReleaseResults
          search={search}
          tag={params.get("tag")}
          license={
            params.get("license") as TrackGroupQueryOptions["license"] | null
          }
          limit={limit}
        />
      )}
      {shows("track") && <TrackResults search={search} />}
      {shows("merch") && <MerchResults search={search} />}
      {shows("fundraiser") && <FundraiserResults search={search} />}
      {shows("label") && <ProfileResults search={search} isLabel {...flags} />}
    </div>
  );
};

export default Index;
