import FormComponent from "components/common/FormComponent";
import FormError from "components/common/FormError";
import { InputEl } from "components/common/Input";
import React from "react";
import { useFormContext } from "react-hook-form";
import { useTranslation } from "react-i18next";

export const toMaxSubscribers = (value?: string) =>
  value ? Number(value) : null;

const MaxSubscribersField: React.FC = () => {
  const { t } = useTranslation("translation", {
    keyPrefix: "subscriptionForm",
  });
  const {
    register,
    formState: { errors },
  } = useFormContext<{ maxSubscribers: string }>();

  return (
    <FormComponent>
      <label htmlFor="input-max-subscribers">{t("maxSubscribers")}</label>
      <InputEl
        id="input-max-subscribers"
        type="number"
        step={1}
        min={1}
        {...register("maxSubscribers", { min: 1 })}
      />
      <small>{t("maxSubscribersHint")}</small>
      {errors.maxSubscribers && (
        <FormError>{t("maxSubscribersError")}</FormError>
      )}
    </FormComponent>
  );
};

export default MaxSubscribersField;
