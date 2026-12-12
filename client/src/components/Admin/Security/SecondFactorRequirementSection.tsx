import { Toggle } from "components/common/Toggle";
import { useSetSecondFactorRequirementMutation } from "queries/mfa";
import React from "react";
import { useTranslation } from "react-i18next";
import { useConfirm } from "utils/useConfirm";

import { useMfaErrorHandler } from "./useMfaErrorHandler";

const SecondFactorRequirementSection: React.FC<{ required: boolean }> = ({
  required,
}) => {
  const { t } = useTranslation("translation", { keyPrefix: "adminSecurity" });
  const { ask } = useConfirm();
  const onError = useMfaErrorHandler();
  const { mutateAsync: setRequirement } =
    useSetSecondFactorRequirementMutation();
  const [toggled, setToggled] = React.useState(required);
  const [isSaving, setIsSaving] = React.useState(false);
  const descriptionId = React.useId();

  React.useEffect(() => {
    setToggled(required);
  }, [required]);

  const onToggle = async (next: boolean) => {
    setToggled(next);
    const confirmation = next
      ? t("confirmTurnOnRequirement")
      : t("confirmTurnOffRequirement");
    if (!(await ask(confirmation))) {
      setToggled(required);
      return;
    }
    setIsSaving(true);
    try {
      await setRequirement(next);
    } catch (e) {
      setToggled(required);
      onError(e);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <Toggle
        label={t("requireToggle")}
        toggled={toggled}
        onClick={onToggle}
        disabled={isSaving}
        ariaDescribedBy={descriptionId}
      />
      <p id={descriptionId}>
        {required ? t("requirementOn") : t("requirementOff")}
      </p>
    </>
  );
};

export default SecondFactorRequirementSection;
