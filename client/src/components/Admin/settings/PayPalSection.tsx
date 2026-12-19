import Box from "components/common/Box";
import FormComponent from "components/common/FormComponent";
import { InputEl } from "components/common/Input";
import React from "react";
import { useFormContext } from "react-hook-form";
import { useTranslation } from "react-i18next";

import { FormSettings } from "./settingsForm";
import SettingsSection from "./SettingsSection";

const isPayPalIncomplete = (paypal: FormSettings["paypal"]) =>
  Boolean(paypal?.enabled) &&
  ![
    paypal?.clientId,
    paypal?.clientSecretConfigured ? "saved" : paypal?.clientSecret,
    paypal?.partnerMerchantId,
    paypal?.attributionId,
  ].every((value) => value?.trim());

const PayPalSection: React.FC = () => {
  const { t } = useTranslation("translation", { keyPrefix: "admin" });
  const { register, watch } = useFormContext<FormSettings>();
  const paypal = watch("paypal");
  const isIncomplete = isPayPalIncomplete(paypal);

  return (
    <SettingsSection id="settings-paypal" title={t("paypalSettings")}>
      <p className="max-w-md">{t("paypalDescription")}</p>
      <FormComponent direction="row">
        <InputEl
          id="input-paypal-enabled"
          type="checkbox"
          aria-describedby={
            isIncomplete ? "warning-paypal-incomplete" : undefined
          }
          {...register("paypal.enabled")}
        />
        <label htmlFor="input-paypal-enabled">{t("paypalEnabled")}</label>
      </FormComponent>
      {isIncomplete && (
        <Box id="warning-paypal-incomplete" variant="warning">
          {t("paypalIncomplete")}
        </Box>
      )}
      <FormComponent direction="row">
        <InputEl
          id="input-paypal-sandbox"
          type="checkbox"
          aria-describedby="hint-paypal-sandbox"
          {...register("paypal.sandbox")}
        />
        <div className="flex flex-col">
          <label htmlFor="input-paypal-sandbox">{t("paypalSandbox")}</label>
          <small id="hint-paypal-sandbox" className="max-w-md">
            {t("paypalSandboxHint")}
          </small>
        </div>
      </FormComponent>
      <FormComponent>
        <label htmlFor="input-paypal-client-id">{t("paypalClientId")}</label>
        <InputEl
          id="input-paypal-client-id"
          type="text"
          className="max-w-md"
          {...register("paypal.clientId")}
        />
      </FormComponent>
      <FormComponent>
        <label htmlFor="input-paypal-client-secret">
          {t("paypalClientSecret")}
        </label>
        <InputEl
          id="input-paypal-client-secret"
          type="password"
          className="max-w-md"
          placeholder={
            paypal?.clientSecretConfigured
              ? t("paypalClientSecretPlaceholderConfigured")
              : t("paypalClientSecretPlaceholderEmpty")
          }
          {...register("paypal.clientSecret")}
        />
      </FormComponent>
      <FormComponent>
        <label htmlFor="input-paypal-partner-merchant-id">
          {t("paypalPartnerMerchantId")}
        </label>
        <InputEl
          id="input-paypal-partner-merchant-id"
          type="text"
          className="max-w-md"
          aria-describedby="hint-paypal-partner-merchant-id"
          {...register("paypal.partnerMerchantId")}
        />
        <small id="hint-paypal-partner-merchant-id" className="max-w-md">
          {t("paypalPartnerMerchantIdHint")}
        </small>
      </FormComponent>
      <FormComponent>
        <label htmlFor="input-paypal-attribution-id">
          {t("paypalAttributionId")}
        </label>
        <InputEl
          id="input-paypal-attribution-id"
          type="text"
          className="max-w-md"
          aria-describedby="hint-paypal-attribution-id"
          {...register("paypal.attributionId")}
        />
        <small id="hint-paypal-attribution-id" className="max-w-md">
          {t("paypalAttributionIdHint")}
        </small>
      </FormComponent>
    </SettingsSection>
  );
};

export default PayPalSection;
