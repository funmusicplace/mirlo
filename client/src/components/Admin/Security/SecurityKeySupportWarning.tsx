import { browserSupportsWebAuthn } from "@simplewebauthn/browser";
import Box from "components/common/Box";
import React from "react";
import { useTranslation } from "react-i18next";

export type SecurityKeyProblem =
  | "unsupported"
  | "noSiteAddress"
  | "originMismatch";

export const securityKeyProblem = (
  expectedOrigin: string | null
): SecurityKeyProblem | undefined => {
  if (!browserSupportsWebAuthn()) {
    return "unsupported";
  }
  if (!expectedOrigin) {
    return "noSiteAddress";
  }
  if (expectedOrigin !== window.location.origin) {
    return "originMismatch";
  }
  return undefined;
};

export const blocksSecurityKeys = (problem?: SecurityKeyProblem) =>
  problem === "unsupported" || problem === "noSiteAddress";

const messageKeys = {
  unsupported: ["webauthnUnavailable", "webauthnUnavailableVerify"],
  noSiteAddress: ["webauthnNoSiteAddress", "webauthnNoSiteAddressVerify"],
  originMismatch: ["webauthnOriginMismatch", "webauthnOriginMismatchVerify"],
} as const;

const SecurityKeySupportWarning: React.FC<{
  id: string;
  problem?: SecurityKeyProblem;
  expectedOrigin: string | null;
  isVerifying?: boolean;
}> = ({ id, problem, expectedOrigin, isVerifying }) => {
  const { t } = useTranslation("translation", { keyPrefix: "adminSecurity" });

  if (!problem) {
    return null;
  }

  const [addKey, verifyKey] = messageKeys[problem];

  return (
    <Box id={id} variant="warning" compact small>
      {t(isVerifying ? verifyKey : addKey, {
        expected: expectedOrigin,
        actual: window.location.origin,
      })}
    </Box>
  );
};

export default SecurityKeySupportWarning;
