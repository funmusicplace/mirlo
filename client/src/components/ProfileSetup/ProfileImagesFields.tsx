import FormComponent from "components/common/FormComponent";
import UploadArtistImage from "components/ManageArtist/UploadArtistImage";
import React from "react";
import { useTranslation } from "react-i18next";

const ProfileImagesFields: React.FC<{ profile: Artist }> = ({ profile }) => {
  const { t } = useTranslation("translation", { keyPrefix: "artistForm" });
  return (
    <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
      <FormComponent className="w-full max-w-60 shrink-0">
        <label htmlFor="avatarimage">{t("avatarLabel")}</label>
        <UploadArtistImage
          existing={profile}
          imageTypeDescription={t("yourAvatar")}
          imageType="avatar"
          height="auto"
          width="100%"
          maxDimensions="1500x1500"
          maxSize="15mb"
        />
      </FormComponent>
      <FormComponent className="w-full grow">
        <label htmlFor="backgroundimage">{t("backgroundImageLabel")}</label>
        <UploadArtistImage
          existing={profile}
          imageTypeDescription={t("backgroundImageDescription")}
          imageType="background"
          height="auto"
          width="100%"
          maxDimensions="2500x2500"
          maxSize="15mb"
        />
      </FormComponent>
    </div>
  );
};

export default ProfileImagesFields;
