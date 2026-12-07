import LoadingSpinner from "components/common/LoadingSpinner";
import { TFunction } from "i18next";
import { CatalogExport } from "queries/catalogExport";
import React from "react";
import { useTranslation } from "react-i18next";

const IN_PROGRESS_STATES = ["PREPARING", "ASSEMBLING"];

const archiveStatus = (
  t: TFunction,
  catalogExport: CatalogExport,
  archiveSize: string | null
) => {
  const withAudio = catalogExport.releases.filter(
    (release) => release.status !== "NO_AUDIO"
  );
  return {
    PREPARING: t("readyCount", {
      ready: withAudio.filter((release) => release.status === "READY").length,
      count: withAudio.length,
    }),
    ASSEMBLING: t("building"),
    FAILED: t("assemblyFailed"),
    READY: archiveSize
      ? t("archiveReady", { size: archiveSize })
      : t("archiveExpired"),
  }[catalogExport.state];
};

const CatalogExportStatus: React.FC<{
  catalogExport: CatalogExport | null | undefined;
  archiveSize: string | null;
}> = ({ catalogExport, archiveSize }) => {
  const { t } = useTranslation("translation", {
    keyPrefix: "catalogExport",
  });

  return (
    <output aria-atomic="true" className="mt-4 flex items-center gap-2">
      {catalogExport && IN_PROGRESS_STATES.includes(catalogExport.state) && (
        <LoadingSpinner size="small" />
      )}
      {catalogExport && archiveStatus(t, catalogExport, archiveSize)}
    </output>
  );
};

export default CatalogExportStatus;
