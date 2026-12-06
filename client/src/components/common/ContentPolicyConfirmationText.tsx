import React from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

const ContentPolicyConfirmationText: React.FC = () => {
  const { t } = useTranslation("translation", { keyPrefix: "welcome" });
  return (
    <Trans
      i18nKey="contentPolicyConfirmation"
      t={t}
      components={{
        strong: <strong></strong>,
        content: <Link to="/pages/content-policy" target="_blank" />,
      }}
    />
  );
};

export default ContentPolicyConfirmationText;
