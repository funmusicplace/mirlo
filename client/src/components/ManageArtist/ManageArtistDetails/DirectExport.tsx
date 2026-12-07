import { ArtistButton } from "components/Artist/ArtistButtons";
import { compact } from "lodash";
import React from "react";
import { useTranslation } from "react-i18next";
import { RiDownloadLine } from "react-icons/ri";
import api from "services/api";
import useErrorHandler from "services/useErrorHandler";

const DirectExport: React.FC<{
  artistId: number;
  includeProfile: boolean;
  includePosts: boolean;
}> = ({ artistId, includeProfile, includePosts }) => {
  const { t } = useTranslation("translation", { keyPrefix: "exportPanel" });
  const errorHandler = useErrorHandler();
  const [isDownloading, setIsDownloading] = React.useState(false);
  const include = compact([
    includeProfile && "profile",
    includePosts && "posts",
  ]).join(",");

  const onDownload = async () => {
    setIsDownloading(true);
    try {
      await api.ensureFreshSession();
      // Navigating lets the browser write the zip straight to disk, where api.downloadFile would hold the whole export in memory.
      window.location.assign(
        `${api.root}manage/artists/${artistId}/export?include=${include}`
      );
    } catch (e) {
      errorHandler(e);
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="w-full">
      <p id="hint-export-download" className="mb-2">
        {t("directHint")}
      </p>
      <ArtistButton
        type="button"
        startIcon={<RiDownloadLine />}
        isLoading={isDownloading}
        disabled={isDownloading || include === ""}
        onClick={onDownload}
        aria-describedby="hint-export-download"
      >
        {t("download")}
      </ArtistButton>
    </div>
  );
};

export default DirectExport;
