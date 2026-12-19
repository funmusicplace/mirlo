import Button from "components/common/Button";
import StickyActionsBar from "components/common/StickyActionsBar";
import React from "react";
import { useTranslation } from "react-i18next";

const SettingsActionsBar: React.FC<{
  formId?: string;
  isSaving: boolean;
  isDisabled?: boolean;
}> = ({ formId, isSaving, isDisabled }) => {
  const { t } = useTranslation("translation", { keyPrefix: "admin" });
  return (
    <StickyActionsBar title={t("settings")} className="max-md:px-3">
      <Button
        type="submit"
        form={formId}
        isLoading={isSaving}
        disabled={isSaving || isDisabled}
      >
        {t("save")}
      </Button>
    </StickyActionsBar>
  );
};

export default SettingsActionsBar;
