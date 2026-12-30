import FormSection from "components/common/FormSection";
import { InputEl } from "components/common/Input";
import React from "react";
import { useFormContext } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { isTrackGroupPublished } from "utils/artist";

export const publicHintKey = (trackGroup: TrackGroup, isPublished: boolean) => {
  if (!isPublished) {
    return trackGroup.hasNotifiedFollowers
      ? "visibilityPublicHintAlreadyNotified"
      : "visibilityPublicHint";
  }
  return trackGroup.isPublic || trackGroup.hasNotifiedFollowers
    ? "visibilityPublicHintPublished"
    : "visibilityPublicHintPublishedNotYetNotified";
};

const VisibilityRadio: React.FC<{
  existingObject: TrackGroup;
}> = ({ existingObject }) => {
  const { t } = useTranslation("translation", { keyPrefix: "manageAlbum" });
  const { watch, setValue } = useFormContext();
  const isPublished = isTrackGroupPublished(existingObject);
  const isPublic = watch("isPublic") ?? existingObject.isPublic;

  const handleChange = (nextValue: boolean) => {
    setValue("isPublic", nextValue, { shouldDirty: true });
  };

  return (
    <FormSection>
      <fieldset className="flex flex-col gap-4">
        <legend>
          <h2>{t(isPublished ? "visibilityPublished" : "visibility")}</h2>
        </legend>
        <label
          htmlFor="input-visibility-public"
          className="flex items-start gap-2 cursor-pointer"
        >
          <InputEl
            id="input-visibility-public"
            type="radio"
            name="visibility"
            checked={isPublic}
            onChange={() => handleChange(true)}
            aria-describedby="hint-visibility-public"
            className="mt-1 w-4 shrink-0"
          />
          <div>
            <span className="font-medium">{t("visibilityPublicLabel")}</span>
            <small id="hint-visibility-public" className="block mt-0.5">
              {t(publicHintKey(existingObject, isPublished))}
            </small>
          </div>
        </label>
        <label
          htmlFor="input-visibility-private"
          className="flex items-start gap-2 cursor-pointer"
        >
          <InputEl
            id="input-visibility-private"
            type="radio"
            name="visibility"
            checked={!isPublic}
            onChange={() => handleChange(false)}
            aria-describedby="hint-visibility-private"
            className="mt-1 w-4 shrink-0"
          />
          <div>
            <span className="font-medium">{t("visibilityPrivateLabel")}</span>
            <small id="hint-visibility-private" className="block mt-0.5">
              {t(
                isPublished
                  ? "visibilityPrivateHintPublished"
                  : "visibilityPrivateHint"
              )}
            </small>
          </div>
        </label>
      </fieldset>
    </FormSection>
  );
};

export default VisibilityRadio;
