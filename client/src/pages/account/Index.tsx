import AccountDetailsFields from "components/Account/AccountDetailsFields";
import type { AccountFormData } from "components/Account/accountForm";
import AccountSectionNav from "components/Account/AccountSectionNav";
import NotificationSettingsFields from "components/Account/NotificationSettingsFields";
import OwnSecondFactors from "components/Admin/Security/OwnSecondFactors";
import Button from "components/common/Button";
import SettingsSection from "components/common/SettingsSection";
import { SideNavLayout } from "components/common/SideNav";
import StickyActionsBar from "components/common/StickyActionsBar";
import CurrencySelect from "components/ManageArtist/CountrySelectForm";
import ConnectedApps from "components/Profile/ConnectedApps";
import DeleteAccount from "components/Profile/DeleteAccount";
import SubsonicCredentials from "components/Profile/SubsonicCredentials";
import { useProfileMutation } from "queries";
import React from "react";
import { FormProvider, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import useErrorHandler from "services/useErrorHandler";
import { useAuthContext } from "state/AuthContext";
import { useSnackbar } from "state/SnackbarContext";

const ACCOUNT_FORM_ID = "account-details-form";

const Index: React.FC = () => {
  const { t, i18n } = useTranslation("translation", { keyPrefix: "profile" });
  const { user } = useAuthContext();
  const [isSaving, setIsSaving] = React.useState(false);
  const errorHandler = useErrorHandler();
  const methods = useForm<AccountFormData>({
    defaultValues: {
      newEmail: user?.email,
      name: user?.name,
      isLabelAccount: user?.isLabelAccount,
      combineSubscriptionEmails: user?.combineSubscriptionEmails,
      urlSlug: user?.urlSlug,
      properties: user?.properties || {},
      accountingEmail: user?.accountingEmail,
    },
  });
  const { handleSubmit } = methods;

  const userId = user?.id;
  const snackbar = useSnackbar();
  const { mutateAsync } = useProfileMutation();

  const doSave = React.useCallback(
    async (data: AccountFormData) => {
      if (userId) {
        try {
          setIsSaving(true);
          if (user.email !== data.newEmail && data.password === "") {
            snackbar("Must set password", { type: "warning" });
          } else {
            const isEmailChange = user.email !== data.newEmail;
            await mutateAsync({ ...data, userId });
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
    [snackbar, userId, user?.email, errorHandler, i18n, mutateAsync, t]
  );

  if (!user) {
    return null;
  }

  return (
    <>
      <h1>{t("account")}</h1>
      <SideNavLayout navWidth="12rem">
        <AccountSectionNav userId={user.id} />
        <div className="min-w-0 max-w-2xl">
          <FormProvider {...methods}>
            <StickyActionsBar className="mb-6 justify-end">
              <Button
                type="submit"
                form={ACCOUNT_FORM_ID}
                disabled={isSaving}
                isLoading={isSaving}
              >
                {t("updateAccountButton")}
              </Button>
            </StickyActionsBar>
            <SettingsSection id="account-details" title={t("accountDetails")}>
              <form
                id={ACCOUNT_FORM_ID}
                onSubmit={handleSubmit(doSave)}
                className="flex flex-col"
              >
                <AccountDetailsFields user={user} />
              </form>
              <CurrencySelect />
            </SettingsSection>
            <SettingsSection
              id="account-notifications"
              title={t("notificationSettings")}
            >
              <form onSubmit={handleSubmit(doSave)}>
                <NotificationSettingsFields />
              </form>
            </SettingsSection>
          </FormProvider>
          <SettingsSection id="account-security" title={t("security")}>
            {user.isAdmin && <OwnSecondFactors />}
            <Link to="/password-reset">{t("resetPasswordLink")}</Link>
          </SettingsSection>
          <ConnectedApps />
          <SubsonicCredentials />
          <SettingsSection
            id="account-delete"
            title={t("deleteAccountSection")}
          >
            <DeleteAccount />
          </SettingsSection>
        </div>
      </SideNavLayout>
    </>
  );
};

export default Index;
