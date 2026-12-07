import { useQuery } from "@tanstack/react-query";
import { ArtistButton } from "components/Artist/ArtistButtons";
import { formatsDisplay } from "components/common/DownloadAlbumButton";
import { CheckBoxLabel } from "components/common/FormCheckbox";
import { InputEl } from "components/common/Input";
import { SelectEl } from "components/common/Select";
import { openOutsideLinkAfter } from "components/Merch/IncludesDigitalDownload";
import { toLanguageTag } from "i18n";
import {
  CATALOG_EXPORT_FORMATS,
  CatalogExportFormat,
  FAIRCAMP_EXPORT_FORMATS,
  queryCatalogExport,
  usePrepareCatalogExportMutation,
} from "queries/catalogExport";
import { useInstanceSettings } from "queries/instanceSettings";
import { queryInstanceArtist } from "queries/settings";
import React from "react";
import { Trans, useTranslation } from "react-i18next";
import useErrorHandler from "services/useErrorHandler";
import { getArtistUrl } from "utils/artist";
import { formatFileSize } from "utils/formatFileSize";

import CatalogExportArchive from "./CatalogExportArchive";
import CatalogExportStatus from "./CatalogExportStatus";
import CatalogExportSupportModal from "./CatalogExportSupportModal";

const CatalogExport: React.FC<{
  artistId: number;
  isLabelProfile?: boolean;
  includeProfile: boolean;
  includePosts: boolean;
  format: CatalogExportFormat;
  onFormatChange: (format: CatalogExportFormat) => void;
  onAsFaircampSiteChange: (asFaircampSite: boolean) => void;
}> = ({
  artistId,
  isLabelProfile,
  includeProfile,
  includePosts,
  format,
  onFormatChange,
  onAsFaircampSiteChange,
}) => {
  const { t, i18n } = useTranslation("translation", {
    keyPrefix: "catalogExport",
  });
  const errorHandler = useErrorHandler();
  const controlsRef = React.useRef<HTMLDivElement>(null);
  const { data: catalogExport, refetch } = useQuery(
    queryCatalogExport(artistId, format)
  );
  const { mutateAsync: prepare, isPending } = usePrepareCatalogExportMutation();
  const { data: instanceArtist } = useQuery(queryInstanceArtist());
  const [isSupportOpen, setIsSupportOpen] = React.useState(false);
  const { name: instanceName } = useInstanceSettings();
  const [faircampChoice, setFaircampChoice] = React.useState<boolean>();
  const [linkPaymentsChoice, setLinkPaymentsChoice] = React.useState<boolean>();
  const archiveSize =
    catalogExport?.archiveSize != null
      ? formatFileSize(
          catalogExport.archiveSize,
          toLanguageTag(i18n.resolvedLanguage)
        )
      : null;
  const asFaircampSite =
    faircampChoice ?? catalogExport?.asFaircampSite ?? false;
  const linkPaymentsToInstance =
    linkPaymentsChoice ?? catalogExport?.linkPaymentsToInstance ?? false;
  const formats = asFaircampSite
    ? CATALOG_EXPORT_FORMATS.filter((option) =>
        FAIRCAMP_EXPORT_FORMATS.includes(option)
      )
    : CATALOG_EXPORT_FORMATS;

  const onFaircampChange = (checked: boolean) => {
    setFaircampChoice(checked);
    if (checked && !FAIRCAMP_EXPORT_FORMATS.includes(format)) {
      onFormatChange(FAIRCAMP_EXPORT_FORMATS[0]);
    }
  };

  React.useEffect(() => {
    onAsFaircampSiteChange(asFaircampSite);
  }, [asFaircampSite, onAsFaircampSiteChange]);

  const wasPending = React.useRef(false);
  React.useEffect(() => {
    if (wasPending.current && !isPending && !isSupportOpen) {
      controlsRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    }
    wasPending.current = isPending;
  }, [isPending, isSupportOpen]);

  const onPrepare = async () => {
    setIsSupportOpen(!!instanceArtist);
    try {
      await prepare({
        artistId,
        format,
        asFaircampSite,
        linkPaymentsToInstance: asFaircampSite && linkPaymentsToInstance,
        includeProfile,
        includePosts,
      });
    } catch (e) {
      setIsSupportOpen(false);
      errorHandler(e);
    }
  };

  const onCloseSupport = () => {
    setIsSupportOpen(false);
    controlsRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
  };

  return (
    <div className="w-full">
      {!isLabelProfile && (
        <div className="mb-4">
          <CheckBoxLabel htmlFor="input-as-faircamp-site">
            <InputEl
              id="input-as-faircamp-site"
              type="checkbox"
              checked={asFaircampSite}
              onChange={(e) => onFaircampChange(e.target.checked)}
              aria-describedby="hint-as-faircamp-site"
            />
            {t("asFaircampSite")}
          </CheckBoxLabel>
          <small
            id="hint-as-faircamp-site"
            className="block text-(--mi-secondary-text-color) mb-1 ml-6"
          >
            <Trans
              t={t}
              i18nKey="asFaircampSiteHint"
              components={{
                faircamp: (
                  <a
                    href="https://faircamp.org"
                    target="_blank"
                    rel="noopener noreferrer"
                    className={openOutsideLinkAfter}
                  />
                ),
              }}
            />
          </small>
          {asFaircampSite && (
            <CheckBoxLabel htmlFor="input-link-payments-to-instance">
              <InputEl
                id="input-link-payments-to-instance"
                type="checkbox"
                checked={linkPaymentsToInstance}
                onChange={(e) => setLinkPaymentsChoice(e.target.checked)}
              />
              {t("linkPayments", { instanceName })}
            </CheckBoxLabel>
          )}
        </div>
      )}
      <div ref={controlsRef} className="flex flex-wrap items-center gap-2">
        <label htmlFor="input-catalog-export-format">{t("format")}</label>
        <SelectEl
          id="input-catalog-export-format"
          className="w-auto!"
          value={format}
          onChange={(e) =>
            onFormatChange(e.target.value as CatalogExportFormat)
          }
        >
          {formats.map((option) => (
            <option key={option} value={option}>
              {formatsDisplay[option]}
            </option>
          ))}
        </SelectEl>
        <ArtistButton
          type="button"
          isLoading={isPending}
          disabled={isPending}
          onClick={onPrepare}
        >
          {t("prepare")}
        </ArtistButton>
      </div>
      <CatalogExportStatus
        catalogExport={catalogExport}
        archiveSize={archiveSize}
      />
      {catalogExport && (
        <CatalogExportArchive
          artistId={artistId}
          includeProfile={includeProfile}
          includePosts={includePosts}
          format={format}
          catalogExport={catalogExport}
          archiveSize={archiveSize}
          onDownloadFailed={refetch}
        />
      )}
      {instanceArtist && (
        <CatalogExportSupportModal
          open={isSupportOpen}
          supportUrl={`${getArtistUrl(instanceArtist)}/support`}
          onClose={onCloseSupport}
        />
      )}
    </div>
  );
};

export default CatalogExport;
