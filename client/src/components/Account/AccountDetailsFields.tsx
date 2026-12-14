import { css } from "@emotion/css";
import CanCreateArtists from "components/CanCreateArtists";
import { ButtonLink } from "components/common/Button";
import FormComponent from "components/common/FormComponent";
import { InputEl } from "components/common/Input";
import { Toggle } from "components/common/Toggle";
import React from "react";
import { useFormContext } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { FaChevronRight, FaEye } from "react-icons/fa";

import type { AccountFormData } from "./accountForm";

const AccountDetailsFields: React.FC<{ user: LoggedInUser }> = ({ user }) => {
  const { t } = useTranslation("translation", { keyPrefix: "profile" });
  const { register, watch, setValue } = useFormContext<AccountFormData>();
  const isLabelAccount = watch("isLabelAccount");
  const newEmail = watch("newEmail");
  const userLabel = user.artists.find((a) => a.type === "LABEL");

  return (
    <>
      <FormComponent>
        <label htmlFor="input-newEmail">{t("email")}</label>
        <InputEl id="input-newEmail" type="email" {...register("newEmail")} />
      </FormComponent>
      {newEmail !== user.email && (
        <FormComponent>
          <label htmlFor="input-password">{t("password")}</label>
          <InputEl
            id="input-password"
            {...register("password")}
            required
            type="password"
          />
        </FormComponent>
      )}
      <FormComponent>
        <label htmlFor="input-name">{t("name")}</label>
        <InputEl id="input-name" {...register("name")} />
      </FormComponent>

      <CanCreateArtists>
        <FormComponent>
          <Toggle
            label={t("isLabelAccount")}
            toggled={isLabelAccount}
            onClick={() => {
              setValue("isLabelAccount", !isLabelAccount);
            }}
          />
          <small>{t("makeSearchable")}</small>
        </FormComponent>
      </CanCreateArtists>
      {isLabelAccount && userLabel?.urlSlug && (
        <div
          className={css`
            display: flex;
            justify-content: flex-end;

            > a {
              margin-left: 1rem;
              margin-bottom: 1.5rem;
            }
          `}
        >
          <ButtonLink
            to={`/account/label`}
            endIcon={<FaChevronRight />}
            variant="link"
          >
            {t("manageLabel")}
          </ButtonLink>
          <ButtonLink
            to={`/${userLabel.urlSlug}`}
            endIcon={<FaEye />}
            variant="link"
          >
            {t("viewLabelPage")}
          </ButtonLink>
        </div>
      )}
    </>
  );
};

export default AccountDetailsFields;
