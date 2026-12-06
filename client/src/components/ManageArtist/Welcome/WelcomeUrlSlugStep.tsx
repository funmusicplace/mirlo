import Button from "components/common/Button";
import FederatedStreamingToggle from "components/ManageArtist/ManageArtistDetails/FederatedStreamingToggle";
import ProfileUrlField from "components/ProfileSetup/ProfileUrlField";
import React from "react";
import { useTranslation } from "react-i18next";
import { FaArrowRight } from "react-icons/fa";

const WelcomeUrlSlugStep: React.FC<{
  artistId?: number;
  isLoading: boolean;
}> = ({ artistId, isLoading }) => {
  const { t } = useTranslation("translation", { keyPrefix: "welcome" });
  return (
    <>
      <ProfileUrlField
        id="input-slug"
        label={t("showInTheURL")}
        currentArtistId={artistId}
        focusOnMount
      />

      <FederatedStreamingToggle />

      <Button isLoading={isLoading} type="submit" endIcon={<FaArrowRight />}>
        {t("next")}
      </Button>
    </>
  );
};

export default WelcomeUrlSlugStep;
