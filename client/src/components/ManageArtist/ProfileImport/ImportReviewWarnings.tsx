import Box from "components/common/Box";
import React from "react";
import { useTranslation } from "react-i18next";
import { formatNameList } from "utils/artist";
import { entryExtension } from "utils/profileImport/importEntries";
import { ImportPlan } from "utils/profileImport/importPlan";
import { isUploadableAudio } from "utils/profileImport/importReleases";

const otherCurrencies = (plan: ImportPlan, currency: string | undefined) =>
  [
    ...new Set(
      plan.releases
        .map((release) => release.price?.currency?.toLowerCase())
        .filter((value): value is string => !!value)
    ),
  ].filter((value) => value !== (currency ?? "usd").toLowerCase());

export const CurrencyWarning: React.FC<{
  plan: ImportPlan;
  currency?: string;
}> = ({ plan, currency }) => {
  const { t, i18n } = useTranslation("translation", {
    keyPrefix: "profileImport",
  });
  const currencies = otherCurrencies(plan, currency);
  if (currencies.length === 0) {
    return null;
  }
  return (
    <Box variant="warning">
      {t("currencyWarning", {
        source: formatNameList(currencies, i18n.language).toUpperCase(),
        target: (currency ?? "usd").toUpperCase(),
      })}
    </Box>
  );
};

export const UnsupportedAudioWarning: React.FC<{ plan: ImportPlan }> = ({
  plan,
}) => {
  const { t, i18n } = useTranslation("translation", {
    keyPrefix: "profileImport",
  });
  const unsupported = plan.releases
    .flatMap((release) => release.tracks.map((track) => track.audio))
    .filter((audio) => !!audio && !isUploadableAudio(audio));
  if (unsupported.length === 0) {
    return null;
  }
  const formats = [
    ...new Set(unsupported.map((audio) => entryExtension(audio!))),
  ];
  return (
    <Box variant="warning">
      {t("unsupportedAudio", {
        count: unsupported.length,
        formats: formatNameList(formats, i18n.language),
      })}
    </Box>
  );
};

export const SiteArtistsWarning: React.FC<{ plan: ImportPlan }> = ({
  plan,
}) => {
  const { t, i18n } = useTranslation("translation", {
    keyPrefix: "profileImport",
  });
  const artists = plan.siteArtists ?? [];
  if (artists.length < 2) {
    return null;
  }
  return (
    <Box variant="warning">
      {t("multipleArtists", {
        list: formatNameList(artists, i18n.language),
      })}
    </Box>
  );
};
