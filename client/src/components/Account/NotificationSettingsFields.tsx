import FormComponent from "components/common/FormComponent";
import { InputEl } from "components/common/Input";
import { Toggle } from "components/common/Toggle";
import React from "react";
import { useFormContext } from "react-hook-form";
import { useTranslation } from "react-i18next";

import type { AccountFormData } from "./accountForm";

const NotificationSettingsFields: React.FC = () => {
  const { t } = useTranslation("translation", { keyPrefix: "profile" });
  const { register, watch, setValue } = useFormContext<AccountFormData>();
  const combineSubscriptionEmails = watch("combineSubscriptionEmails");

  return (
    <>
      <FormComponent>
        <label htmlFor="input-accountingEmail">{t("accountingEmail")}</label>
        <InputEl id="input-accountingEmail" {...register("accountingEmail")} />
      </FormComponent>
      <FormComponent>
        <Toggle
          label={t("combineSubscriptionEmails")}
          toggled={combineSubscriptionEmails}
          onClick={() => {
            setValue("combineSubscriptionEmails", !combineSubscriptionEmails);
          }}
        />
        <small>{t("combineSubscriptionEmailsDescription")}</small>
      </FormComponent>
    </>
  );
};

export default NotificationSettingsFields;
