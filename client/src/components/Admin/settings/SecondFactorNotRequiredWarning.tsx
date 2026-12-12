import { useQuery } from "@tanstack/react-query";
import Box from "components/common/Box";
import { queryMfaStatus } from "queries/mfa";
import React from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

const SecondFactorNotRequiredWarning: React.FC = () => {
  const { t } = useTranslation("translation", { keyPrefix: "admin" });
  const { data: status } = useQuery(queryMfaStatus());

  if (!status || status.secondFactorRequired) {
    return null;
  }

  return (
    <Box variant="warning" className="mb-6">
      <Trans
        t={t}
        i18nKey="secondFactorNotRequired"
        components={{ securityLink: <Link to="/admin/security" /> }}
      />
    </Box>
  );
};

export default SecondFactorNotRequiredWarning;
