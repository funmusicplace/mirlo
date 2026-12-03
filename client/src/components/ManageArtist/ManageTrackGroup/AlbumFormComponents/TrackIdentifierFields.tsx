import FormError from "components/common/FormError";
import { InputEl } from "components/common/Input";
import React from "react";
import { useFormContext } from "react-hook-form";
import { useTranslation } from "react-i18next";

const ISRC_REGEX = /^[A-Z]{2}[A-Z0-9]{3}[0-9]{7}$/;
const ISWC_REGEX = /^T\d{10}$/i;

const IdentifierField: React.FC<{
  name: "isrc" | "iswc";
  trackId: number;
  isValid: (value: string) => boolean;
}> = ({ name, trackId, isValid }) => {
  const { t } = useTranslation("translation", { keyPrefix: "manageAlbum" });
  const { register, watch } = useFormContext<{ isrc: string; iswc: string }>();
  const value = watch(name);
  const showWarning = !!value?.trim() && !isValid(value);
  const inputId = `input-${name}-${trackId}`;
  const hintId = `hint-${name}-${trackId}`;
  const errorId = `error-${name}-${trackId}`;

  return (
    <div>
      <label htmlFor={inputId}>{t(`${name}Code`)}</label>
      <InputEl
        id={inputId}
        aria-describedby={showWarning ? `${hintId} ${errorId}` : hintId}
        {...register(name)}
      />
      <small id={hintId} className="block max-w-prose">
        {t(`${name}Hint`)}
      </small>
      {showWarning && <FormError id={errorId}>{t(`${name}Invalid`)}</FormError>}
    </div>
  );
};

const TrackIdentifierFields: React.FC<{ trackId: number }> = ({ trackId }) => (
  <>
    <IdentifierField
      name="isrc"
      trackId={trackId}
      isValid={(value) => ISRC_REGEX.test(value.replace(/-/g, ""))}
    />
    <IdentifierField
      name="iswc"
      trackId={trackId}
      isValid={(value) => ISWC_REGEX.test(value.replace(/[\s.-]/g, ""))}
    />
  </>
);

export default TrackIdentifierFields;
