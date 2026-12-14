import { useQuery } from "@tanstack/react-query";
import LoadingSpinner from "components/common/LoadingSpinner";
import { queryMfaStatus } from "queries/mfa";
import React from "react";
import { useTranslation } from "react-i18next";

import AddSecurityKey from "./AddSecurityKey";
import AuthenticatorAppSection from "./AuthenticatorAppSection";
import RecoveryCodesModal from "./RecoveryCodesModal";
import RecoveryCodesSection from "./RecoveryCodesSection";
import SecurityKeysList from "./SecurityKeysList";
import VerifySecondFactor from "./VerifySecondFactor";

const OwnSecondFactors: React.FC = () => {
  const { t } = useTranslation("translation", { keyPrefix: "adminSecurity" });
  const { data: status, isLoading } = useQuery(queryMfaStatus());
  const [recoveryCodes, setRecoveryCodes] = React.useState<string[] | null>(
    null
  );

  const content = () => {
    if (isLoading) {
      return <LoadingSpinner />;
    }
    if (!status) {
      return null;
    }
    if (status.hasFactors && !status.verified) {
      return (
        <div className="flex flex-col gap-4">
          <p>{t("gateIntroVerify")}</p>
          <VerifySecondFactor status={status} />
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-8">
        <section className="flex flex-col gap-4">
          <h3>{t("securityKeys")}</h3>
          <SecurityKeysList securityKeys={status.securityKeys} />
          <AddSecurityKey
            expectedOrigin={status.webauthnOrigin}
            onRecoveryCodes={setRecoveryCodes}
          />
        </section>
        <section className="flex flex-col gap-4">
          <h3>{t("authenticatorApp")}</h3>
          <AuthenticatorAppSection
            totpEnabled={status.totpEnabled}
            onRecoveryCodes={setRecoveryCodes}
          />
        </section>
        {status.hasFactors && (
          <section className="flex flex-col gap-4">
            <h3>{t("recoveryCodes")}</h3>
            <RecoveryCodesSection
              remaining={status.recoveryCodesRemaining}
              onRecoveryCodes={setRecoveryCodes}
            />
          </section>
        )}
      </div>
    );
  };

  return (
    <div className="mb-8">
      {content()}
      <RecoveryCodesModal
        codes={recoveryCodes}
        onClose={() => setRecoveryCodes(null)}
      />
    </div>
  );
};

export default OwnSecondFactors;
