import Button from "components/common/Button";
import { useSetSecondFactorRequirementMutation } from "queries/mfa";
import React from "react";
import { useTranslation } from "react-i18next";

import { useMfaErrorHandler } from "./useMfaErrorHandler";

const SecondFactorRequirementQuestion: React.FC<{
  onRequire: () => void;
}> = ({ onRequire }) => {
  const { t } = useTranslation("translation", { keyPrefix: "adminSecurity" });
  const onError = useMfaErrorHandler();
  const { mutateAsync: setRequirement, isPending } =
    useSetSecondFactorRequirementMutation();

  const dontRequire = async () => {
    try {
      await setRequirement(false);
    } catch (e) {
      onError(e);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <h1>{t("requirementTitle")}</h1>
      <p>{t("requirementIntro")}</p>
      <p>{t("requirementLocalHint")}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          buttonRole="primary"
          onClick={onRequire}
          disabled={isPending}
        >
          {t("requireSecondFactor")}
        </Button>
        <Button
          type="button"
          variant="outlined"
          onClick={dontRequire}
          isLoading={isPending}
          disabled={isPending}
        >
          {t("dontRequireSecondFactor")}
        </Button>
      </div>
    </div>
  );
};

export default SecondFactorRequirementQuestion;
