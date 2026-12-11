import Button from "components/common/Button";
import { useSetSecondFactorRequirementMutation } from "queries/mfa";
import React from "react";
import { useTranslation } from "react-i18next";

import { useMfaErrorHandler } from "./useMfaErrorHandler";

const SecondFactorRequirementQuestion: React.FC = () => {
  const { t } = useTranslation("translation", { keyPrefix: "adminSecurity" });
  const onError = useMfaErrorHandler();
  const {
    mutateAsync: setRequirement,
    isPending,
    variables,
  } = useSetSecondFactorRequirementMutation();

  const choose = async (required: boolean) => {
    try {
      await setRequirement(required);
    } catch (e) {
      onError(e);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <h2>{t("requirementTitle")}</h2>
      <p>{t("requirementIntro")}</p>
      <p>{t("requirementLocalHint")}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          buttonRole="primary"
          onClick={() => choose(true)}
          isLoading={isPending && variables === true}
          disabled={isPending}
        >
          {t("requireSecondFactor")}
        </Button>
        <Button
          type="button"
          variant="outlined"
          onClick={() => choose(false)}
          isLoading={isPending && variables === false}
          disabled={isPending}
        >
          {t("dontRequireSecondFactor")}
        </Button>
      </div>
    </div>
  );
};

export default SecondFactorRequirementQuestion;
