import { css } from "@emotion/css";
import FormComponent from "components/common/FormComponent";
import { InputEl } from "components/common/Input";
import { Toggle } from "components/common/Toggle";
import ApplyPlatformFeeButton from "components/ManageArtist/ManageArtistDetails/ApplyPlatformFeeButton";
import ArtistFormColors from "components/ManageArtist/ManageArtistDetails/ArtistFormColors";
import FederatedStreamingToggle from "components/ManageArtist/ManageArtistDetails/FederatedStreamingToggle";
import ThankYouMessageEditors from "components/ManageArtist/ManageArtistDetails/ThankYouMessageEditors";
import PaymentSlider from "components/ManageArtist/ManageTrackGroup/AlbumFormComponents/PaymentSlider";
import SavingInput from "components/ManageArtist/ManageTrackGroup/AlbumFormComponents/SavingInput";
import UploadArtistImage from "components/ManageArtist/UploadArtistImage";
import {
  ArtistFormData,
  ArtistFormSection,
} from "pages/manage/artists/{artistId}/customize/Index";
import { useFormContext } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { profileHasCapability } from "utils/profileCapabilities";

import { bp } from "../../../constants";

type ToggleName =
  | "activityPub"
  | "allowFediverseMentions"
  | "allowDirectMessages"
  | "notifyOnSubscriptionEnd";

const FormToggle: React.FC<{
  name: ToggleName;
  label: string;
  hint: string;
  hintId: string;
  id?: string;
}> = ({ name, label, hint, hintId, id }) => {
  const { watch, setValue } = useFormContext<ArtistFormData>();
  const toggled = watch(name);
  return (
    <FormComponent>
      <Toggle
        id={id}
        ariaDescribedBy={hintId}
        label={label}
        toggled={toggled}
        onClick={() => setValue(name, !toggled)}
      />
      <small id={hintId}>{hint}</small>
    </FormComponent>
  );
};

export const AppearanceSection: React.FC<{ artist: Artist }> = ({ artist }) => {
  const { t } = useTranslation("translation", { keyPrefix: "artistForm" });
  const { register } = useFormContext<ArtistFormData>();
  return (
    <ArtistFormSection>
      <div
        className={css`
          display: flex;
          width: 100%;
          margin-bottom: 1rem;
          gap: 5%;
          @media (max-width: ${bp.medium}px) {
            flex-direction: column;
          }
        `}
      >
        <div
          className={css`
            flex: 35%;
            flex-direction: column;
          `}
        >
          <FormComponent>
            <ArtistFormColors />
          </FormComponent>
        </div>
        <div
          className={css`
            flex: 55%;
            @media (max-width: ${bp.medium}px) {
              flex-direction: column;
              padding-bottom: 2rem !important;
            }
          `}
        >
          <FormComponent>
            <label>{t("backgroundImageLabel")}</label>
            <UploadArtistImage
              existing={artist}
              imageTypeDescription={t("backgroundImageDescription")}
              imageType="background"
              height="auto"
              width="100%"
              maxDimensions="2500x2500"
              maxSize="15mb"
            />
          </FormComponent>
          <FormComponent>
            <label
              htmlFor="input-tile-background-image"
              className="flex items-center gap-2"
            >
              <InputEl
                aria-describedby="hint-tile-background-image"
                id="input-tile-background-image"
                type="checkbox"
                {...register("properties.tileBackgroundImage")}
              />
              <span>{t("tileImage")}</span>
            </label>
            <small id="hint-tile-background-image">
              {t("tileImageDescription")}
            </small>
          </FormComponent>
        </div>
      </div>
    </ArtistFormSection>
  );
};

export const SalesSection: React.FC<{ artistId: number }> = ({ artistId }) => {
  const { t } = useTranslation("translation", { keyPrefix: "artistForm" });
  return (
    <ArtistFormSection className="flex-col">
      <FormComponent className="w-full max-w-[500px]">
        <PaymentSlider
          label={t("defaultPlatformFee")}
          url={`manage/artists/${artistId}`}
          ariaDescribedBy="hint-default-platform-fee"
          keyName="defaultPlatformFee"
          extraData={{
            artistId: 0,
          }}
        />
        <small id="hint-default-platform-fee">
          {t("defaultPlatformFeeDescription")}
        </small>
        <ApplyPlatformFeeButton artistId={artistId} />
      </FormComponent>
      <FormComponent className="w-full max-w-[300px]">
        <label>{t("maxFreePlays")}</label>
        <SavingInput
          type="number"
          min={0}
          step={1}
          placeholder=""
          url={`manage/artists/${artistId}`}
          formKey="maxFreePlays"
        />
        <small>{t("maxFreePlaysDescription")}</small>
      </FormComponent>
    </ArtistFormSection>
  );
};

export const SocialWebSection: React.FC<{ artist: Artist }> = ({ artist }) => {
  const { t } = useTranslation("translation", { keyPrefix: "artistForm" });
  const activityPub = useFormContext<ArtistFormData>().watch("activityPub");
  return (
    <ArtistFormSection className="flex-col">
      <FormToggle
        name="activityPub"
        label={t("enableActivityPub")}
        hint={t("makeSearchable")}
        hintId="hint-enable-activity-pub"
      />
      {activityPub && (
        <FormToggle
          id="input-allow-fediverse-mentions"
          name="allowFediverseMentions"
          label={t("allowFediverseMentions")}
          hint={t("allowFediverseMentionsDescription")}
          hintId="hint-allow-fediverse-mentions"
        />
      )}
      {profileHasCapability(artist, "releases") && <FederatedStreamingToggle />}
      {profileHasCapability(artist, "directMessages") && (
        <FormToggle
          name="allowDirectMessages"
          label={t("allowDirectMessages")}
          hint={t("allowDirectMessagesDescription")}
          hintId="hint-allow-direct-messages"
        />
      )}
    </ArtistFormSection>
  );
};

export const MessagesSection: React.FC<{
  artist: Artist;
  onArtistUpdated: () => void;
}> = ({ artist, onArtistUpdated }) => {
  const { t } = useTranslation("translation", { keyPrefix: "artistForm" });
  return (
    <ArtistFormSection className="flex-col">
      <ThankYouMessageEditors
        artist={artist}
        onArtistUpdated={onArtistUpdated}
      />
      <FormToggle
        name="notifyOnSubscriptionEnd"
        label={t("notifyOnSubscriptionEnd")}
        hint={t("notifyOnSubscriptionEndDescription")}
        hintId="hint-notify-on-subscription-end"
      />
    </ArtistFormSection>
  );
};
