import { css } from "@emotion/css";
import CanCreateArtists from "components/CanCreateArtists";
import Button, { ButtonLink } from "components/common/Button";
import FormComponent from "components/common/FormComponent";
import { InputEl } from "components/common/Input";
import { Toggle } from "components/common/Toggle";
import WidthContainer from "components/common/WidthContainer";
import CurrencySelect from "components/ManageArtist/CountrySelectForm";
import ConnectedApps from "components/Profile/ConnectedApps";
import DeleteAccount from "components/Profile/DeleteAccount";
import HighContrastRadio from "components/Profile/HighContrastRadio";
import { useProfileMutation } from "queries";
import React from "react";
import { FormProvider, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { FaChevronRight, FaEye } from "react-icons/fa";
import { Link } from "react-router-dom";
import useErrorHandler from "services/useErrorHandler";
import { useAuthContext } from "state/AuthContext";
import { useSnackbar } from "state/SnackbarContext";

type FormData = {
  name: string;
  isLabelAccount: boolean;
  combineSubscriptionEmails: boolean;
  newEmail?: string;
  password?: string;
  urlSlug?: string;
  properties?: LoggedInUser["properties"];
  accountingEmail?: string;
};

const Index: React.FC = () => {
  const { t, i18n } = useTranslation("translation", { keyPrefix: "profile" });
  const { user, refreshLoggedInUser } = useAuthContext();
  const [isSaving, setIsSaving] = React.useState(false);
  const errorHandler = useErrorHandler();
  const methods = useForm<FormData>({
    defaultValues: {
      newEmail: user?.email,
      name: user?.name,
      isLabelAccount: user?.isLabelAccount,
      combineSubscriptionEmails: user?.combineSubscriptionEmails,
      urlSlug: user?.urlSlug,
      properties: {
        ...user?.properties,
        highContrast: user?.properties?.highContrast ?? "system",
      },
      accountingEmail: user?.accountingEmail,
    },
  });
  const { register, handleSubmit, watch, setValue, reset } = methods;

  const userId = user?.id;
  const snackbar = useSnackbar();
  const { mutateAsync } = useProfileMutation();

  const isLabelAccount = watch("isLabelAccount");
  const combineSubscriptionEmails = watch("combineSubscriptionEmails");
  const newEmail = watch("newEmail");

  const doSave = React.useCallback(
    async (data: FormData) => {
      if (userId) {
        try {
          setIsSaving(true);
          if (user.email !== data.newEmail && data.password === "") {
            snackbar("Must set password", { type: "warning" });
          } else {
            const isEmailChange = user.email !== data.newEmail;
            const properties = {
              ...(user.properties ?? {}),
              ...(data.properties ?? {}),
              highContrast:
                data.properties?.highContrast ??
                user.properties?.highContrast ??
                "system",
              highContrastOffArtistIds:
                data.properties?.highContrastOffArtistIds ??
                user.properties?.highContrastOffArtistIds,
            };
            await mutateAsync({ ...data, userId, properties });
            reset({
              ...data,
              properties,
            });
            refreshLoggedInUser();
            snackbar(
              isEmailChange
                ? i18n.t("verificationEmailSent")
                : t("profileUpdated"),
              { type: "success" }
            );
          }
        } catch (e) {
          errorHandler(e);
        } finally {
          setIsSaving(false);
        }
      }
    },
    [
      snackbar,
      userId,
      user?.email,
      user?.properties,
      errorHandler,
      i18n,
      mutateAsync,
      t,
      refreshLoggedInUser,
      reset,
    ]
  );

  if (!user) {
    return null;
  }

  const userLabel = user.artists.find((a) => a.type === "LABEL");

  return (
    <WidthContainer variant="medium" justify="center">
      <h1>{t("account")}</h1>
      <FormProvider {...methods}>
        <form
          onSubmit={handleSubmit(doSave)}
          className={css`
            display: flex;
            flex-direction: column;
          `}
        >
          <FormComponent>
            <label htmlFor="input-newEmail">{t("email")}</label>
            <InputEl
              id="input-newEmail"
              type="email"
              {...register("newEmail")}
            />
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
          <HighContrastRadio />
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
          {isLabelAccount && (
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
              {userLabel?.urlSlug && (
                <>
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
                </>
              )}
            </div>
          )}
          <FormComponent>
            <label htmlFor="input-accountingEmail">
              {t("accountingEmail")}
            </label>
            <InputEl
              id="input-accountingEmail"
              {...register("accountingEmail")}
            />
          </FormComponent>
          <FormComponent>
            <Toggle
              label={t("combineSubscriptionEmails")}
              toggled={combineSubscriptionEmails}
              onClick={() => {
                setValue(
                  "combineSubscriptionEmails",
                  !combineSubscriptionEmails
                );
              }}
            />
            <small>{t("combineSubscriptionEmailsDescription")}</small>
          </FormComponent>
          <FormComponent
            className={css`
              display: flex;
              align-items: flex-end !important;
              justify-content: flex-end !important;
            `}
          >
            <Button type="submit" disabled={isSaving} isLoading={isSaving}>
              {t("updateAccountButton")}
            </Button>
          </FormComponent>
        </form>
        <CurrencySelect />
        <Link
          className={css`
            margin-top: 1rem;
            display: block;
          `}
          to="/password-reset"
        >
          {t("resetPasswordLink")}
        </Link>

        <ConnectedApps />
        <DeleteAccount />
      </FormProvider>
    </WidthContainer>
  );
};

export default Index;
