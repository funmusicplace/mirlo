import FormComponent from "components/common/FormComponent";
import SlugInput from "components/common/SlugInput";
import React from "react";
import { useFormContext } from "react-hook-form";
import { Trans, useTranslation } from "react-i18next";

const ProfileUrlField: React.FC<{
  id: string;
  label: string;
  currentArtistId?: number;
  currentName?: string;
  focusOnMount?: boolean;
}> = ({ id, label, currentArtistId, currentName, focusOnMount }) => {
  const { t } = useTranslation("translation", { keyPrefix: "welcome" });
  const { watch } = useFormContext<{ urlSlug: string }>();
  const slugInputRef = React.useRef<{ focus: () => void }>(null);
  const urlSlug = watch("urlSlug");

  React.useEffect(() => {
    if (focusOnMount) {
      slugInputRef.current?.focus();
    }
  }, [focusOnMount]);

  return (
    <FormComponent>
      <label htmlFor={id}>{label}</label>
      <small id={`${id}-preview`}>
        <Trans
          i18nKey="thisWillLookLikeURL"
          t={t}
          components={{
            span: (
              <span className="font-bold p-1 bg-(--mi-tint-x-color)"></span>
            ),
          }}
          values={{ url: `${window.location.host}/${urlSlug ?? ""}` }}
        />
      </small>
      <SlugInput
        ariaDescribedBy={`${id}-preview`}
        id={id}
        ref={slugInputRef}
        type="artist"
        currentArtistId={currentArtistId}
        currentName={currentName}
      />
    </FormComponent>
  );
};

export default ProfileUrlField;
