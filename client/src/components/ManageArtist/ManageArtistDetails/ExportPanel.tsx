import { useQuery } from "@tanstack/react-query";
import { CheckBoxLabel } from "components/common/FormCheckbox";
import { InputEl } from "components/common/Input";
import {
  CatalogExport as CatalogExportRow,
  CatalogExportFormat,
  queryCatalogExport,
} from "queries/catalogExport";
import React from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";

import CatalogExport from "./CatalogExport";
import DirectExport from "./DirectExport";

type ExportPart = "profile" | "posts" | "music";

const EXPORT_PARTS: ExportPart[] = ["profile", "posts", "music"];
const CATALOG_EXPORT_ANCHOR = "#catalog-export";

type ExportChoice = Partial<Record<ExportPart, boolean>>;

const includedParts = (
  choice: ExportChoice,
  archive: CatalogExportRow | null | undefined,
  openedFromEmail: boolean
): Record<ExportPart, boolean> => ({
  profile: choice.profile ?? archive?.includeProfile ?? true,
  posts: choice.posts ?? archive?.includePosts ?? true,
  music: choice.music ?? (!!archive || openedFromEmail),
});

const ExportPanel: React.FC<{ artistId: number; isLabelProfile?: boolean }> = ({
  artistId,
  isLabelProfile,
}) => {
  const { t } = useTranslation("translation", { keyPrefix: "exportPanel" });
  const { hash } = useLocation();
  const [format, setFormat] = React.useState<CatalogExportFormat>("flac");
  const { data: archive } = useQuery(queryCatalogExport(artistId, format));
  const [choice, setChoice] = React.useState<ExportChoice>({});
  const [asFaircampSite, setAsFaircampSite] = React.useState(false);
  const included = includedParts(
    choice,
    archive,
    hash === CATALOG_EXPORT_ANCHOR
  );
  const onFormatChange = (next: CatalogExportFormat) => {
    setFormat(next);
    setChoice((current) => ({ ...current, music: true }));
  };

  const isProfileLocked = included.music && asFaircampSite;
  const isChecked = (part: ExportPart) =>
    included[part] || (part === "profile" && isProfileLocked);

  return (
    <section
      id={CATALOG_EXPORT_ANCHOR.slice(1)}
      aria-labelledby="export-title"
      className="w-full"
    >
      <h2 id="export-title">{t("title")}</h2>
      <div
        role="group"
        aria-labelledby="label-export-include"
        className="mb-4 flex flex-col gap-1"
      >
        <p id="label-export-include" className="mb-1">
          {t("question")}
        </p>
        {EXPORT_PARTS.map((part) => (
          <CheckBoxLabel key={part} htmlFor={`input-export-include-${part}`}>
            <InputEl
              id={`input-export-include-${part}`}
              type="checkbox"
              checked={isChecked(part)}
              disabled={part === "profile" && isProfileLocked}
              onChange={(event) => {
                if (part === "music" && !event.target.checked) {
                  setAsFaircampSite(false);
                }
                setChoice((current) => ({
                  ...current,
                  [part]: event.target.checked,
                }));
              }}
            />
            {t(part)}
          </CheckBoxLabel>
        ))}
      </div>
      {included.music ? (
        <>
          <p className="mb-2">{t("musicHint")}</p>
          <CatalogExport
            artistId={artistId}
            isLabelProfile={isLabelProfile}
            includeProfile={isChecked("profile")}
            includePosts={included.posts}
            format={format}
            onFormatChange={onFormatChange}
            onAsFaircampSiteChange={setAsFaircampSite}
          />
        </>
      ) : (
        <DirectExport
          artistId={artistId}
          includeProfile={included.profile}
          includePosts={included.posts}
        />
      )}
    </section>
  );
};

export default ExportPanel;
