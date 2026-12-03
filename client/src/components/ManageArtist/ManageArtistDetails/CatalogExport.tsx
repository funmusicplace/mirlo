import { useQuery } from "@tanstack/react-query";
import { ArtistButton } from "components/Artist/ArtistButtons";
import { formatsDisplay } from "components/common/DownloadAlbumButton";
import { CheckBoxLabel } from "components/common/FormCheckbox";
import { InputEl } from "components/common/Input";
import LoadingSpinner from "components/common/LoadingSpinner";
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
import { RiDownloadLine } from "react-icons/ri";
import api from "services/api";
import useErrorHandler from "services/useErrorHandler";
import { getArtistUrl } from "utils/artist";
import { formatFileSize } from "utils/formatFileSize";

import CatalogExportReleaseRow from "./CatalogExportReleaseRow";
import CatalogExportSupportModal from "./CatalogExportSupportModal";

const NEEDS_ATTENTION = ["FAILED", "OUTDATED", "QUEUED"];
const PREVIEW_RELEASE_COUNT = 10;

const CatalogExport: React.FC<{
  artistId: number;
  isLabelProfile?: boolean;
}> = ({ artistId, isLabelProfile }) => {
  const { t, i18n } = useTranslation("translation", {
    keyPrefix: "catalogExport",
  });
  const errorHandler = useErrorHandler();
  const [format, setFormat] = React.useState<CatalogExportFormat>("flac");
  const [isDownloading, setIsDownloading] = React.useState(false);
  const [showAllReleases, setShowAllReleases] = React.useState(false);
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
      setFormat(FAIRCAMP_EXPORT_FORMATS[0]);
    }
  };

  const releasesWithAudio =
    catalogExport?.releases.filter(
      (release) => release.status !== "NO_AUDIO"
    ) ?? [];
  const readyCount = releasesWithAudio.filter(
    (release) => release.status === "READY"
  ).length;
  const hasFailedReleases = releasesWithAudio.some(
    (release) => release.status === "FAILED"
  );
  const releases = React.useMemo(
    () =>
      [...(catalogExport?.releases ?? [])].sort(
        (a, b) =>
          Number(NEEDS_ATTENTION.includes(b.status)) -
          Number(NEEDS_ATTENTION.includes(a.status))
      ),
    [catalogExport?.releases]
  );

  const locale = toLanguageTag(i18n.resolvedLanguage);
  const archiveSize =
    catalogExport?.archiveSize != null
      ? formatFileSize(catalogExport.archiveSize, locale)
      : null;
  const visibleReleases = showAllReleases
    ? releases
    : releases.slice(0, PREVIEW_RELEASE_COUNT);
  const hasChangedReleases =
    catalogExport?.state === "READY" &&
    archiveSize !== null &&
    releases.some((release) => release.status === "OUTDATED");
  const isInProgress =
    catalogExport?.state === "PREPARING" ||
    catalogExport?.state === "ASSEMBLING";
  const status = catalogExport
    ? {
        PREPARING: t("readyCount", {
          ready: readyCount,
          count: releasesWithAudio.length,
        }),
        ASSEMBLING: t("building"),
        FAILED: t("assemblyFailed"),
        READY: archiveSize
          ? t("archiveReady", { size: archiveSize })
          : t("archiveExpired"),
      }[catalogExport.state]
    : null;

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

  const onDownload = async () => {
    setIsDownloading(true);
    try {
      const result = await api.downloadFile(
        `manage/artists/${artistId}/catalogExport/download?format=${format}`,
        { fallbackName: `${format}.zip` }
      );
      if (!result.ok) {
        errorHandler(new Error(result.error));
        refetch();
      }
    } catch (e) {
      errorHandler(e);
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <section
      id="catalog-export"
      aria-labelledby="catalog-export-title"
      className="w-full"
    >
      <h2 id="catalog-export-title">{t("title")}</h2>
      <p className="mb-2">{t("explain")}</p>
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
          onChange={(e) => setFormat(e.target.value as CatalogExportFormat)}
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
      <output aria-atomic="true" className="mt-4 flex items-center gap-2">
        {isInProgress && <LoadingSpinner size="small" />}
        {status}
      </output>
      {catalogExport && (
        <>
          {archiveSize !== null && catalogExport.archiveExpiresAt && (
            <div className="mt-2">
              <ArtistButton
                type="button"
                startIcon={<RiDownloadLine />}
                isLoading={isDownloading}
                disabled={isDownloading}
                onClick={onDownload}
              >
                {t("downloadArchive", { size: archiveSize })}
              </ArtistButton>
              <p className="mt-2 text-sm">
                {t("availability", {
                  date: new Intl.DateTimeFormat(locale, {
                    dateStyle: "long",
                  }).format(new Date(catalogExport.archiveExpiresAt)),
                })}
              </p>
            </div>
          )}
          {hasChangedReleases && (
            <p className="mt-2 text-sm">{t("releasesChanged")}</p>
          )}
          {hasFailedReleases && catalogExport.state === "READY" && (
            <p className="mt-2 text-sm">{t("failedNotIncluded")}</p>
          )}
          <ul
            role="list"
            className="list-none divide-y divide-(--mi-darken-background-color)"
          >
            {visibleReleases.map((release) => (
              <CatalogExportReleaseRow
                key={release.trackGroupId}
                release={release}
              />
            ))}
          </ul>
          {releases.length > PREVIEW_RELEASE_COUNT && (
            <div className="flex justify-center">
              <ArtistButton
                type="button"
                variant="transparent"
                color="foreground"
                size="compact"
                onClick={() => setShowAllReleases(!showAllReleases)}
              >
                {showAllReleases
                  ? t("showFewerReleases")
                  : t("seeAllReleases", { count: releases.length })}
              </ArtistButton>
            </div>
          )}
        </>
      )}
      {instanceArtist && (
        <CatalogExportSupportModal
          open={isSupportOpen}
          supportUrl={`${getArtistUrl(instanceArtist)}/support`}
          onClose={onCloseSupport}
        />
      )}
    </section>
  );
};

export default CatalogExport;
