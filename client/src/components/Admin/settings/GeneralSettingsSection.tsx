import FormComponent from "components/common/FormComponent";
import { InputEl } from "components/common/Input";
import SettingsSection from "components/common/SettingsSection";
import React from "react";
import { useFormContext } from "react-hook-form";
import { useTranslation } from "react-i18next";

import InstanceArtistSelector from "./InstanceArtistSelector";
import { FormSettings } from "./settingsForm";
import SplashSettings from "./SplashSettings";

const GeneralSettingsSection: React.FC = () => {
  const { t } = useTranslation("translation", { keyPrefix: "admin" });
  const { register, watch } = useFormContext<FormSettings>();
  const showHeroOnHome = watch("instanceCustomization.showHeroOnHome");

  return (
    <SettingsSection id="settings-general" title={t("generalSettings")}>
      <FormComponent>
        <label htmlFor="input-cdn-url">{t("cdnUrl")}</label>
        <InputEl
          id="input-cdn-url"
          type="text"
          className="max-w-md"
          aria-describedby="hint-cdn-url"
          {...register("cdnUrl")}
        />
        <small id="hint-cdn-url" className="max-w-md">
          {t("cdnUrlHint")}
        </small>
      </FormComponent>

      <FormComponent direction="row">
        <InputEl
          id="input-show-queue-dashboard"
          type="checkbox"
          {...register("showQueueDashboard")}
        />
        <label htmlFor="input-show-queue-dashboard">
          {t("showQueueDashboard")}
        </label>
      </FormComponent>

      <FormComponent direction="row">
        <InputEl
          id="input-show-hero-on-home"
          type="checkbox"
          aria-describedby="hint-show-hero-on-home"
          {...register("instanceCustomization.showHeroOnHome")}
        />
        <div className="flex flex-col">
          <label htmlFor="input-show-hero-on-home">{t("showHeroOnHome")}</label>
          <small id="hint-show-hero-on-home" className="max-w-md">
            {t("showHeroOnHomeHint")}
          </small>
        </div>
      </FormComponent>

      {showHeroOnHome && <SplashSettings />}

      <FormComponent
        role="group"
        aria-labelledby="label-instance-artist"
        aria-describedby="hint-instance-artist"
      >
        <span id="label-instance-artist" className="text-base font-semibold">
          {t("instanceArtist")}
        </span>
        <InstanceArtistSelector />
        <small id="hint-instance-artist">{t("instanceArtistHint")}</small>
      </FormComponent>
    </SettingsSection>
  );
};

export default GeneralSettingsSection;
