import { browserSupportsWebAuthn } from "@simplewebauthn/browser";
import Box from "components/common/Box";
import React from "react";
import { useTranslation } from "react-i18next";

const SecurityKeySupportWarning: React.FC<{
  id: string;
  expectedOrigin: string | null;
  isVerifying?: boolean;
}> = ({ id, expectedOrigin, isVerifying }) => {
  const { t } = useTranslation("translation", { keyPrefix: "adminSecurity" });
  const actualOrigin = window.location.origin;

  const isOriginMismatch = !!expectedOrigin && expectedOrigin !== actualOrigin;

  let message: string | null = null;
  if (!browserSupportsWebAuthn()) {
    message = t(
      isVerifying ? "webauthnUnavailableVerify" : "webauthnUnavailable"
    );
  } else if (isOriginMismatch) {
    message = t(
      isVerifying ? "webauthnOriginMismatchVerify" : "webauthnOriginMismatch",
      { expected: expectedOrigin, actual: actualOrigin }
    );
  }

  if (!message) {
    return null;
  }

  return (
    <Box id={id} variant="warning" compact small>
      {message}
    </Box>
  );
};

export default SecurityKeySupportWarning;
