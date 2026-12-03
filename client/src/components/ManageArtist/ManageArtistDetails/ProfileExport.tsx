import { ArtistButton } from "components/Artist/ArtistButtons";
import React from "react";
import { useTranslation } from "react-i18next";
import { RiDownloadLine } from "react-icons/ri";
import api from "services/api";
import useErrorHandler from "services/useErrorHandler";

const ProfileExport: React.FC<{
  artistId: number;
  isLabelProfile?: boolean;
}> = ({ artistId, isLabelProfile }) => {
  const { t } = useTranslation("translation", { keyPrefix: "profileExport" });
  const errorHandler = useErrorHandler();
  const [isDownloading, setIsDownloading] = React.useState(false);

  const onDownload = async () => {
    setIsDownloading(true);
    try {
      const result = await api.downloadFile(
        `manage/artists/${artistId}/profileExport`,
        { fallbackName: "profile.zip" }
      );
      if (!result.ok) {
        errorHandler(new Error(result.error));
      }
    } catch (e) {
      errorHandler(e);
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <section aria-labelledby="profile-export-title" className="w-full">
      <h2 id="profile-export-title">{t("title")}</h2>
      <p className="mb-2">
        {isLabelProfile ? t("explainLabel") : t("explain")}
      </p>
      <ArtistButton
        type="button"
        startIcon={<RiDownloadLine />}
        isLoading={isDownloading}
        disabled={isDownloading}
        onClick={onDownload}
      >
        {t("download")}
      </ArtistButton>
    </section>
  );
};

export default ProfileExport;
