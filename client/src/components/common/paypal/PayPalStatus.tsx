import { useQuery, useQueryClient } from "@tanstack/react-query";
import LoadingBlocks from "components/Artist/LoadingBlocks";
import Box from "components/common/Box";
import { checkIfFeatureEnabled } from "components/common/FeatureFlag";
import PaymentAccountResetModal from "components/common/PaymentAccountResetModal";
import { queryUserPaymentAccount } from "queries";
import { useInstanceSettings } from "queries/instanceSettings";
import React from "react";
import { Trans, useTranslation } from "react-i18next";
import api from "services/api";
import { useAuthContext } from "state/AuthContext";

import Button from "../Button";

const problemKeys: Record<string, string> = {
  emailNotConfirmed: "paypalEmailNotConfirmed",
  paymentsNotReceivable: "paypalPaymentsNotReceivable",
  permissionsMissing: "paypalPermissionsMissing",
  accountNotFound: "paypalAccountNotFound",
};

const PayPalAccountStatus: React.FC<{ status: PaymentAccountStatus }> = ({
  status,
}) => {
  const { t } = useTranslation("translation", { keyPrefix: "manage" });
  const { name: instanceName } = useInstanceSettings();
  if (!status.canReceivePayments) {
    return (
      <Box variant="warning">
        {(status.problems ?? []).map((problem) => (
          <p key={problem}>
            {t(problemKeys[problem] ?? "paypalNotReady", { instanceName })}
          </p>
        ))}
      </Box>
    );
  }
  return (
    <Box variant="info">
      <Trans
        t={t}
        i18nKey="paypalConnected"
        components={{ strong: <strong /> }}
      />
      <p>
        {t("paypalAccountDetails", {
          accountId: status.accountId,
          email: status.email ?? "",
        })}
      </p>
      <p>{t("paypalPermissions", { instanceName })}</p>
    </Box>
  );
};

const PayPalStatus = () => {
  const { user } = useAuthContext();
  const { paypal } = useInstanceSettings();
  const { t } = useTranslation("translation", { keyPrefix: "manage" });
  const queryClient = useQueryClient();
  const visible = !!paypal && checkIfFeatureEnabled(user ?? null, "paypal");
  const { data: status, isLoading } = useQuery(
    queryUserPaymentAccount(user?.id, "paypal", visible)
  );

  if (!visible || !user) {
    return null;
  }
  if (isLoading) {
    return <LoadingBlocks rows={2} height="2rem" />;
  }

  return (
    <div className="flex flex-col gap-4 mt-6">
      <p>{t("paypalStatusIntro")}</p>
      {status && <PayPalAccountStatus status={status} />}
      <div className="flex gap-2">
        {!status?.canReceivePayments && (
          <a href={api.paymentProcessor.paypalConnect(user.id)}>
            <Button wrap>{t("connectPayPal")}</Button>
          </a>
        )}
        <PaymentAccountResetModal
          processor="paypal"
          hasAccount={!!status}
          userId={user.id}
          userEmail={user.email}
          onReset={() =>
            queryClient.invalidateQueries({
              queryKey: ["fetchUserPaymentAccount"],
            })
          }
        />
      </div>
    </div>
  );
};

export default PayPalStatus;
