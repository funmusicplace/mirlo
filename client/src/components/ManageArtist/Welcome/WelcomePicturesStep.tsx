import Button from "components/common/Button";
import ProfileImagesFields from "components/ProfileSetup/ProfileImagesFields";
import React from "react";
import { useTranslation } from "react-i18next";
import { FaArrowRight } from "react-icons/fa";
import { useNavigate } from "react-router-dom";

const WelcomePicturesStep: React.FC<{ artist: Artist }> = ({ artist }) => {
  const { t } = useTranslation("translation", { keyPrefix: "welcome" });
  const navigate = useNavigate();
  return (
    <div className="flex flex-col gap-4">
      <p className="m-0">{t("addPictures")}</p>
      <ProfileImagesFields profile={artist} />
      <Button
        type="button"
        endIcon={<FaArrowRight />}
        onClick={() => navigate(`/manage/artists/${artist.id}/customize`)}
      >
        {t("customizeYourPage")}
      </Button>
      <Button
        type="button"
        variant="outlined"
        endIcon={<FaArrowRight />}
        onClick={() => navigate(`/${artist.urlSlug}`)}
      >
        {t("takeMeToTheArtistPage")}
      </Button>
    </div>
  );
};

export default WelcomePicturesStep;
