import { SelectEl } from "components/common/Select";
import React from "react";
import { useFormContext } from "react-hook-form";
import { useTranslation } from "react-i18next";

const SelectTrackPreview: React.FC<{
  statusKey: string;
  id?: string;
  disabled?: boolean;
}> = ({ statusKey, id, disabled }) => {
  const { register } = useFormContext();
  const { t } = useTranslation("translation", { keyPrefix: "manageAlbum" });

  return (
    <SelectEl
      id={id}
      defaultValue="paid"
      {...register(statusKey)}
      disabled={disabled}
    >
      <option value="preview">{t("preview")}</option>
      <option value="must-own">{t("mustOwn")}</option>
    </SelectEl>
  );
};

export default SelectTrackPreview;
