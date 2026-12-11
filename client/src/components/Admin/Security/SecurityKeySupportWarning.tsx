import React from "react";
import { useTranslation } from "react-i18next";

export const isWebAuthnAvailable = () =>
  window.isSecureContext && typeof window.PublicKeyCredential === "function";

const SecurityKeySupportWarning: React.FC<{
  expectedOrigin: string | null;
}> = ({ expectedOrigin }) => {
  const { t } = useTranslation("translation", { keyPrefix: "adminSecurity" });
  const actualOrigin = window.location.origin;

  const isOriginMismatch = !!expectedOrigin && expectedOrigin !== actualOrigin;

  let message: string | null = null;
  if (!isWebAuthnAvailable()) {
    message = t("webauthnUnavailable");
  } else if (isOriginMismatch) {
    message = t("webauthnOriginMismatch", {
      expected: expectedOrigin,
      actual: actualOrigin,
    });
  }

  if (!message) {
    return null;
  }

  return (
    <p
      role="status"
      className="px-3 py-2 text-sm bg-(--mi-warning-background-color) text-(--mi-warning-text-color)"
    >
      {message}
    </p>
  );
};

export default SecurityKeySupportWarning;
