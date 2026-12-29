import Button from "components/common/Button";
import FormComponent from "components/common/FormComponent";
import { InputEl } from "components/common/Input";
import TextArea from "components/common/TextArea";
import React from "react";
import { useFieldArray, useFormContext } from "react-hook-form";
import { useTranslation } from "react-i18next";

import { FormSettings } from "./settingsForm";

const PolicyNotificationsField: React.FC = () => {
  const { t } = useTranslation("translation", { keyPrefix: "admin" });
  const { control, register } = useFormContext<FormSettings>();
  const { fields, append, remove } = useFieldArray({
    control,
    name: "policyNotifications",
  });

  return (
    <fieldset className="flex w-full flex-col gap-4">
      <legend>{t("policyNotifications")}</legend>
      <small>{t("policyNotificationsHint")}</small>
      {fields.map((field, index) => (
        <div
          key={field.id}
          className="flex flex-col gap-2 border-l-2 border-(--mi-darken-x-background-color) pl-4"
        >
          <FormComponent>
            <label htmlFor={`input-policy-notification-name-${index}`}>
              {t("policyNotificationName")}
            </label>
            <InputEl
              id={`input-policy-notification-name-${index}`}
              type="text"
              required
              {...register(`policyNotifications.${index}.name`)}
            />
          </FormComponent>
          <FormComponent>
            <label htmlFor={`input-policy-notification-text-${index}`}>
              {t("policyNotificationText")}
            </label>
            <TextArea
              id={`input-policy-notification-text-${index}`}
              rows={6}
              required
              {...register(`policyNotifications.${index}.text`)}
            />
          </FormComponent>
          <div>
            <Button
              type="button"
              variant="outlined"
              size="compact"
              onClick={() => remove(index)}
            >
              {t("removePolicyNotification")}
            </Button>
          </div>
        </div>
      ))}
      <div>
        <Button
          type="button"
          variant="outlined"
          size="compact"
          onClick={() => append({ name: "", text: "" })}
        >
          {t("addPolicyNotification")}
        </Button>
      </div>
    </fieldset>
  );
};

export default PolicyNotificationsField;
