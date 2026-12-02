import { CatalogExportRelease } from "queries/catalogExport";
import React from "react";
import { useTranslation } from "react-i18next";

const CatalogExportReleaseRow: React.FC<{ release: CatalogExportRelease }> = ({
  release,
}) => {
  const { t } = useTranslation("translation", { keyPrefix: "catalogExport" });
  const { t: tAlbums } = useTranslation("translation", {
    keyPrefix: "artistAlbumsTable",
  });

  const status =
    release.status === "READY" && release.missingTrackCount > 0
      ? t("statusReadyMissing", { count: release.missingTrackCount })
      : t(
          {
            QUEUED: "statusQueued",
            READY: "statusReady",
            FAILED: "statusFailed",
            NO_AUDIO: "statusNoAudio",
            OUTDATED: "statusOutdated",
          }[release.status]
        );

  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <span className="min-w-0 break-words">
        {release.title || (
          <span className="italic">{tAlbums("untitledRelease")}</span>
        )}
      </span>
      <span className="text-sm">{status}</span>
    </li>
  );
};

export default CatalogExportReleaseRow;
