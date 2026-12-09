import { toLanguageTag } from "i18n";
import { CatalogExport, CatalogExportFormat } from "queries/catalogExport";
import React from "react";
import { useTranslation } from "react-i18next";

import CatalogExportDownload from "./CatalogExportDownload";
import CatalogExportReleaseList from "./CatalogExportReleaseList";

const CatalogExportArchive: React.FC<{
  artistId: number;
  format: CatalogExportFormat;
  catalogExport: CatalogExport;
  archiveSize: string | null;
  includeProfile: boolean;
  includePosts: boolean;
  onDownloadFailed: () => void;
}> = ({
  artistId,
  format,
  catalogExport,
  archiveSize,
  includeProfile,
  includePosts,
  onDownloadFailed,
}) => {
  const { t, i18n } = useTranslation("translation", {
    keyPrefix: "catalogExport",
  });
  const locale = toLanguageTag(i18n.resolvedLanguage);
  const { releases, state, archiveExpiresAt } = catalogExport;
  const isReady = state === "READY";

  return (
    <>
      {archiveSize !== null && archiveExpiresAt && (
        <CatalogExportDownload
          artistId={artistId}
          format={format}
          archiveSize={archiveSize}
          expiresAt={archiveExpiresAt}
          locale={locale}
          onDownloadFailed={onDownloadFailed}
        />
      )}
      {isReady &&
        archiveSize !== null &&
        releases.some((release) => release.status === "OUTDATED") && (
          <p className="mt-2 text-sm">{t("releasesChanged")}</p>
        )}
      {isReady && releases.some((release) => release.status === "FAILED") && (
        <p className="mt-2 text-sm">{t("failedNotIncluded")}</p>
      )}
      {isReady &&
        archiveSize !== null &&
        (catalogExport.includeProfile !== includeProfile ||
          catalogExport.includePosts !== includePosts) && (
          <p className="mt-2 text-sm">{t("contentsChanged")}</p>
        )}
      <CatalogExportReleaseList releases={releases} />
    </>
  );
};

export default CatalogExportArchive;
