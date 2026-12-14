import { useQuery } from "@tanstack/react-query";
import { queryMfaStatus } from "queries/mfa";
import React from "react";
import { useTranslation } from "react-i18next";

import SecondFactorRequirementSection from "./SecondFactorRequirementSection";

const SecondFactorRequirementSettings: React.FC = () => {
  const { t } = useTranslation("translation", { keyPrefix: "adminSecurity" });
  const { data: status } = useQuery(queryMfaStatus());

  if (!status) {
    return null;
  }

  return (
    <section className="mb-8 flex flex-col gap-4">
      <h3>{t("requirement")}</h3>
      <SecondFactorRequirementSection required={status.secondFactorRequired} />
    </section>
  );
};

export default SecondFactorRequirementSettings;
