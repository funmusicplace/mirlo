import { ArtistButton } from "components/Artist/ArtistButtons";
import { CatalogExport } from "queries/catalogExport";
import React from "react";
import { useTranslation } from "react-i18next";

import CatalogExportReleaseRow from "./CatalogExportReleaseRow";

const NEEDS_ATTENTION = ["FAILED", "OUTDATED", "QUEUED"];
const PREVIEW_RELEASE_COUNT = 10;

const CatalogExportReleaseList: React.FC<{
  releases: CatalogExport["releases"];
}> = ({ releases }) => {
  const { t } = useTranslation("translation", { keyPrefix: "catalogExport" });
  const [showAllReleases, setShowAllReleases] = React.useState(false);
  const sorted = React.useMemo(
    () =>
      [...releases].sort(
        (a, b) =>
          Number(NEEDS_ATTENTION.includes(b.status)) -
          Number(NEEDS_ATTENTION.includes(a.status))
      ),
    [releases]
  );
  const visible = showAllReleases
    ? sorted
    : sorted.slice(0, PREVIEW_RELEASE_COUNT);

  return (
    <>
      <ul
        role="list"
        className="list-none divide-y divide-(--mi-darken-background-color)"
      >
        {visible.map((release) => (
          <CatalogExportReleaseRow
            key={release.trackGroupId}
            release={release}
          />
        ))}
      </ul>
      {sorted.length > PREVIEW_RELEASE_COUNT && (
        <div className="flex justify-center">
          <ArtistButton
            type="button"
            variant="transparent"
            color="foreground"
            size="compact"
            onClick={() => setShowAllReleases(!showAllReleases)}
          >
            {showAllReleases
              ? t("showFewerReleases")
              : t("seeAllReleases", { count: sorted.length })}
          </ArtistButton>
        </div>
      )}
    </>
  );
};

export default CatalogExportReleaseList;
