import Button from "components/common/Button";
import FederatedStreamingToggle from "components/ManageArtist/ManageArtistDetails/FederatedStreamingToggle";
import ProfileUrlField from "components/ProfileSetup/ProfileUrlField";
import React from "react";
import { useTranslation } from "react-i18next";
import { FaArrowRight } from "react-icons/fa";

const WelcomeUrlSlugStep: React.FC<{
  artistId?: number;
  isLoading: boolean;
  onGoToArtistPage: () => void;
}> = ({ artistId, isLoading, onGoToArtistPage }) => {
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
        {t("customizeYourPage")}
      </Button>

      <Button
        type="button"
        variant="outlined"
        endIcon={<FaArrowRight />}
        className="mt-4"
        disabled={isLoading}
        onClick={onGoToArtistPage}
      >
        {t("takeMeToTheArtistPage")}
      </Button>
    </>
  );
};

export default WelcomeUrlSlugStep;
