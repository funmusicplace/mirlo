import FormComponent from "components/common/FormComponent";
import { InputEl } from "components/common/Input";
import Modal from "components/common/Modal";
import React from "react";
import { useTranslation } from "react-i18next";
import api from "services/api";
import { useSnackbar } from "state/SnackbarContext";

import Button from "./Button";

// Clears the payment account stored against the user: recovery when a Stripe
// account was deleted/disconnected out-of-band (see #2085), and disconnecting
// PayPal.
//
// Two-step 2FA flow per maintainer feedback on PR #2107:
//   1. Send a 6-digit code to the user's email (POST /resetCode)
//   2. User enters code + password to confirm (POST /reset)
const stripeLabels = {
  button: "resetStripeAccount",
  description: "resetStripeAccountDescription",
  confirm: "resetStripeAccountConfirm",
  done: "stripeAccountReset",
};

const paypalLabels = {
  button: "disconnectPayPal",
  description: "disconnectPayPalDescription",
  confirm: "disconnectPayPalConfirm",
  done: "paypalDisconnected",
};

const labels = { stripe: stripeLabels, paypal: paypalLabels };

const PaymentAccountResetModal: React.FC<{
  userId: number;
  userEmail: string;
  onReset: () => void;
  processor: PaymentProcessor;
  hasAccount: boolean;
}> = ({ userId, userEmail, onReset, processor, hasAccount }) => {
  const { t } = useTranslation("translation", { keyPrefix: "manage" });
  const snackbar = useSnackbar();
  const [open, setOpen] = React.useState(false);
  const [password, setPassword] = React.useState("");
  const [code, setCode] = React.useState("");
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [isSendingCode, setIsSendingCode] = React.useState(false);
  const [codeSent, setCodeSent] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const label = labels[processor];

  const close = React.useCallback(() => {
    setOpen(false);
    setPassword("");
    setCode("");
    setError(null);
    setCodeSent(false);
  }, []);

  const handleSendCode = React.useCallback(async () => {
    setError(null);
    setIsSendingCode(true);
    try {
      await api.post(
        `manage/users/${userId}/paymentAccounts/${processor}/resetCode`,
        {}
      );
      setCodeSent(true);
      snackbar(t("stripeResetCodeSent", { email: userEmail }), {
        type: "success",
      });
    } catch {
      setError(t("stripeResetCodeFailed"));
    } finally {
      setIsSendingCode(false);
    }
  }, [userId, userEmail, processor, snackbar, t]);

  const handleSubmit = React.useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setError(null);
      setIsSubmitting(true);
      try {
        await api.post(
          `manage/users/${userId}/paymentAccounts/${processor}/reset`,
          {
            password,
            code,
          }
        );
        snackbar(t(label.done), { type: "success" });
        onReset();
        close();
      } catch {
        setError(t("stripeAccountResetFailed"));
      } finally {
        setIsSubmitting(false);
      }
    },
    [userId, processor, label, password, code, snackbar, t, onReset, close]
  );

  if (!hasAccount) {
    return null;
  }

  return (
    <>
      <Button
        wrap
        type="button"
        variant="dashed"
        size="compact"
        onClick={() => setOpen(true)}
      >
        {t(label.button)}
      </Button>
      <Modal size="small" open={open} onClose={close} title={t(label.button)}>
        <p className="mb-4">{t(label.description)}</p>
        {!codeSent ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm">
              {t("stripeResetStep1", { email: userEmail })}
            </p>
            {error && (
              <p className="text-sm text-(--mi-red-700)" role="alert">
                {error}
              </p>
            )}
            <div className="flex gap-2 justify-end">
              <Button
                type="button"
                variant="dashed"
                size="compact"
                onClick={close}
                disabled={isSendingCode}
              >
                {t("cancel")}
              </Button>
              <Button
                type="button"
                size="compact"
                onClick={handleSendCode}
                disabled={isSendingCode}
                isLoading={isSendingCode}
              >
                {t("stripeResetSendCode")}
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <p className="text-sm">
              {t("stripeResetStep2", { email: userEmail })}
            </p>
            <FormComponent>
              <label htmlFor="reset-stripe-code">
                {t("verificationCodeLabel")}
              </label>
              <InputEl
                id="reset-stripe-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(ev) => setCode(ev.target.value)}
                required
              />
            </FormComponent>
            <FormComponent>
              <label htmlFor="reset-stripe-password">
                {t("confirmPasswordLabel")}
              </label>
              <InputEl
                id="reset-stripe-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(ev) => setPassword(ev.target.value)}
                required
              />
            </FormComponent>
            {error && (
              <p className="text-sm text-(--mi-red-700)" role="alert">
                {error}
              </p>
            )}
            <div className="flex gap-2 justify-end">
              <Button
                type="button"
                variant="dashed"
                size="compact"
                onClick={close}
                disabled={isSubmitting}
              >
                {t("cancel")}
              </Button>
              <Button
                type="submit"
                size="compact"
                disabled={isSubmitting || !code || !password}
                isLoading={isSubmitting}
              >
                {t(label.confirm)}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
};

export default PaymentAccountResetModal;
