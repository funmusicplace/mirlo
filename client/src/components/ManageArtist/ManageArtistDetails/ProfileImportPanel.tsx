import { ArtistButtonLink } from "components/Artist/ArtistButtons";
import React from "react";
import { useTranslation } from "react-i18next";
import { RiUploadLine } from "react-icons/ri";

const ProfileImportPanel: React.FC<{ artistId: number }> = ({ artistId }) => {
  const { t } = useTranslation("translation", { keyPrefix: "profileImport" });
  return (
    <section aria-labelledby="profile-import-title" className="w-full">
      <h2 id="profile-import-title">{t("panelTitle")}</h2>
      <p className="mb-2">{t("panelExplain")}</p>
      <ArtistButtonLink
        to={`/manage/import?artistId=${artistId}`}
        startIcon={<RiUploadLine />}
      >
        {t("startAnImport")}
      </ArtistButtonLink>
    </section>
  );
};

export default ProfileImportPanel;
