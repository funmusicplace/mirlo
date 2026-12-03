import { useQuery } from "@tanstack/react-query";
import { ArtistButton } from "components/Artist/ArtistButtons";
import LicenseForm from "components/common/LicenseForm";
import Modal from "components/common/Modal";
import { SelectEl } from "components/common/Select";
import { openOutsideLinkAfter } from "components/Merch/IncludesDigitalDownload";
import { queryLicenses } from "queries/licenses";
import React from "react";
import { useFormContext } from "react-hook-form";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

const ManageTrackLicense: React.FC<{ id: string; label: string }> = ({
  id,
  label,
}) => {
  const [isModalOpen, setIsModalOpen] = React.useState(false);
  const { t } = useTranslation("translation", { keyPrefix: "manageAlbum" });
  const methods = useFormContext();
  const hintId = `hint-${id.replace(/^input-/, "")}`;

  const { data: licenses, refetch } = useQuery(queryLicenses());

  const callback = React.useCallback(() => {
    refetch();
    setIsModalOpen(false);
  }, [refetch]);

  return (
    <>
      <Modal
        open={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={t("addALicense")}
      >
        <LicenseForm callback={callback} />
      </Modal>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <SelectEl
        id={id}
        aria-describedby={hintId}
        className="w-full max-w-md"
        {...methods.register("licenseId")}
      >
        <option value="">{t("selectALicense")}</option>
        {licenses?.results.map((license) => (
          <option key={license.id} value={license.id}>
            {license.short}
          </option>
        ))}
      </SelectEl>
      <small id={hintId} className="mt-1 block max-w-prose">
        <Trans
          t={t}
          i18nKey="whatMeanLicense"
          components={{
            a: (
              <Link
                className={openOutsideLinkAfter}
                to="https://en.m.wikipedia.org/wiki/TRIPS_Agreement"
                target="_blank"
                rel="noopener noreferrer"
              ></Link>
            ),
          }}
        />
      </small>
      <small className="mt-3 flex flex-wrap items-center gap-2">
        {t("dontSeeTheLicenseYouWant")}
        <ArtistButton
          variant="dashed"
          onClick={() => setIsModalOpen(true)}
          type="button"
          size="compact"
        >
          {t("addIt")}
        </ArtistButton>
      </small>
    </>
  );
};

export default ManageTrackLicense;
