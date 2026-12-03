import Button from "components/common/Button";
import StickyActionsBar from "components/common/StickyActionsBar";
import React from "react";
import { useTranslation } from "react-i18next";

const SettingsActionsBar: React.FC<{
  isSaving: boolean;
  isDisabled?: boolean;
}> = ({ isSaving, isDisabled }) => {
  const { t } = useTranslation("translation", { keyPrefix: "admin" });
  return (
    <StickyActionsBar className="mb-6 justify-end">
      <Button
        type="submit"
        uppercase
        isLoading={isSaving}
        disabled={isSaving || isDisabled}
      >
        {t("save")}
      </Button>
    </StickyActionsBar>
  );
};

export default SettingsActionsBar;
