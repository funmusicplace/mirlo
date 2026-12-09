import { ArtistButton } from "components/Artist/ArtistButtons";
import { CatalogExportFormat } from "queries/catalogExport";
import React from "react";
import { useTranslation } from "react-i18next";
import { RiDownloadLine } from "react-icons/ri";
import api from "services/api";
import useErrorHandler from "services/useErrorHandler";

const CatalogExportDownload: React.FC<{
  artistId: number;
  format: CatalogExportFormat;
  archiveSize: string;
  expiresAt: string;
  locale: string | undefined;
  onDownloadFailed: () => void;
}> = ({
  artistId,
  format,
  archiveSize,
  expiresAt,
  locale,
  onDownloadFailed,
}) => {
  const { t } = useTranslation("translation", { keyPrefix: "catalogExport" });
  const errorHandler = useErrorHandler();
  const [isDownloading, setIsDownloading] = React.useState(false);

  const onDownload = async () => {
    setIsDownloading(true);
    try {
      const result = await api.downloadFile(
        `manage/artists/${artistId}/catalogExport/download?format=${format}`,
        { fallbackName: `${format}.zip` }
      );
      if (!result.ok) {
        errorHandler(new Error(result.error));
        onDownloadFailed();
      }
    } catch (e) {
      errorHandler(e);
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="mt-2">
      <ArtistButton
        type="button"
        startIcon={<RiDownloadLine />}
        isLoading={isDownloading}
        disabled={isDownloading}
        onClick={onDownload}
      >
        {t("downloadArchive", { size: archiveSize })}
      </ArtistButton>
      <p className="mt-2 text-sm">
        {t("availability", {
          date: new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(
            new Date(expiresAt)
          ),
        })}
      </p>
    </div>
  );
};

export default CatalogExportDownload;
