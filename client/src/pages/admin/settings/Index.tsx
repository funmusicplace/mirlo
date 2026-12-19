import AdminPageContainer from "components/Admin/AdminPageContainer";
import FeaturedArtistsSelector from "components/Admin/FeaturedArtistsSelector";
import SecondFactorRequirementSettings from "components/Admin/Security/SecondFactorRequirementSettings";
import EmailProviderSection from "components/Admin/settings/EmailProviderSection";
import FontsSection from "components/Admin/settings/FontsSection";
import GeneralSettingsSection from "components/Admin/settings/GeneralSettingsSection";
import IdentitySettingsSection from "components/Admin/settings/IdentitySettingsSection";
import PayPalSection from "components/Admin/settings/PayPalSection";
import PlatformPolicySection from "components/Admin/settings/PlatformPolicySection";
import PoliciesSection from "components/Admin/settings/PoliciesSection";
import SecuritySection from "components/Admin/settings/SecuritySection";
import SettingsActionsBar from "components/Admin/settings/SettingsActionsBar";
import { FormSettings } from "components/Admin/settings/settingsForm";
import SettingsSection from "components/Admin/settings/SettingsSection";
import SettingsSectionNav from "components/Admin/settings/SettingsSectionNav";
import StripeSection from "components/Admin/settings/StripeSection";
import TrustLevelsSection from "components/Admin/settings/TrustLevelsSection";
import useAdminSettingsForm from "components/Admin/settings/useAdminSettingsForm";
import Box from "components/common/Box";
import {
  SideNavLayout,
  SideNavStickyHead,
  useIsSideNavCollapsed,
} from "components/common/SideNav";
import { useInstanceSettings } from "queries/instanceSettings";
import React from "react";
import { FormProvider } from "react-hook-form";
import { Trans, useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router-dom";
import { APIResponseError } from "services/api";
import { useSnackbar } from "state/SnackbarContext";

const SETTINGS_FORM_ID = "admin-settings";

const Index = () => {
  const { t } = useTranslation("translation", { keyPrefix: "admin" });
  const snackbar = useSnackbar();
  const isSideNavCollapsed = useIsSideNavCollapsed();
  const { setupStage } = useInstanceSettings();
  const [isSaving, setIsSaving] = React.useState(false);
  const {
    methods,
    isLoaded,
    hasLoadError,
    featuredArtists,
    setFeaturedArtistsOverride,
    saveSettings,
  } = useAdminSettingsForm();
  const { handleSubmit } = methods;
  const { hash } = useLocation();

  React.useEffect(() => {
    if (isLoaded && hash) {
      document.getElementById(hash.slice(1))?.scrollIntoView();
    }
  }, [isLoaded, hash]);

  React.useEffect(() => {
    if (isLoaded) {
      snackbar("Settings loaded", { type: "success" });
    }
  }, [isLoaded, snackbar]);

  React.useEffect(() => {
    if (hasLoadError) {
      snackbar("Oops something went wrong", { type: "warning" });
    }
  }, [hasLoadError, snackbar]);

  const updateSettings = React.useCallback(
    async (data: Partial<FormSettings>) => {
      setIsSaving(true);
      try {
        await saveSettings(data);
        snackbar("Settings updated", { type: "success" });
      } catch (e) {
        console.error(e);
        snackbar(
          e instanceof APIResponseError && e.status < 500
            ? e.message
            : "Oops something went wrong",
          { type: "warning" }
        );
      } finally {
        setIsSaving(false);
      }
    },
    [saveSettings, snackbar]
  );

  return (
    <AdminPageContainer noTopPadding>
      <FormProvider {...methods}>
        <SideNavStickyHead className="max-md:-mx-3">
          <SettingsActionsBar
            formId={SETTINGS_FORM_ID}
            isSaving={isSaving}
            isDisabled={!isLoaded}
          />
          {isSideNavCollapsed && <SettingsSectionNav />}
        </SideNavStickyHead>
        {setupStage !== "done" && (
          <Box variant="info" className="mt-6">
            <Trans
              t={t}
              i18nKey="setupGuideUnfinished"
              components={{ guideLink: <Link to="/admin/setup" /> }}
            />
          </Box>
        )}
        <SideNavLayout navWidth="12rem" className="mt-6">
          {!isSideNavCollapsed && <SettingsSectionNav />}
          <div className="max-w-2xl">
            <form id={SETTINGS_FORM_ID} onSubmit={handleSubmit(updateSettings)}>
              <IdentitySettingsSection />
              <FontsSection />
              <GeneralSettingsSection />
              <PlatformPolicySection />
              <SettingsSection
                id="settings-featured-artists"
                title={t("featuredArtists")}
              >
                <FeaturedArtistsSelector
                  value={featuredArtists}
                  onChange={setFeaturedArtistsOverride}
                />
              </SettingsSection>

              <StripeSection
                saveKey={() => saveSettings(methods.getValues())}
              />

              <PayPalSection />

              <EmailProviderSection />

              <PoliciesSection />

              <TrustLevelsSection />
            </form>
            <SecuritySection formId={SETTINGS_FORM_ID}>
              <SecondFactorRequirementSettings />
            </SecuritySection>
          </div>
        </SideNavLayout>
      </FormProvider>
    </AdminPageContainer>
  );
};

export default Index;
