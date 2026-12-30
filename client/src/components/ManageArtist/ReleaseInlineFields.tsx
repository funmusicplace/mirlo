import { publicHintKey } from "components/ManageArtist/ManageTrackGroup/AlbumFormComponents/VisibilityRadio";
import { useDefaultCurrency } from "queries/instanceSettings";
import { useUpdateTrackGroupMutation } from "queries/trackGroups";
import React from "react";
import { useTranslation } from "react-i18next";
import { isTrackGroupPublished } from "utils/artist";

import InlineEditCell from "./InlineEditCell";
import InlinePriceCell from "./InlinePriceCell";

const pad = (n: number) => String(n).padStart(2, "0");

const toLocalDateString = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const useSaveRelease = (release: TrackGroup) => {
  const { mutateAsync } = useUpdateTrackGroupMutation();
  return (trackGroup: Partial<TrackGroup>) =>
    mutateAsync({ trackGroupId: release.id, trackGroup });
};

export const PublishedAtField: React.FC<{ release: TrackGroup }> = ({
  release,
}) => {
  const { t } = useTranslation("translation", { keyPrefix: "inlineEdit" });
  const { t: tTable } = useTranslation("translation", {
    keyPrefix: "artistAlbumsTable",
  });
  const save = useSaveRelease(release);
  const isPublished = isTrackGroupPublished(release);
  const current = release.publishedAt
    ? toLocalDateString(new Date(release.publishedAt))
    : "";
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);

  return (
    <InlineEditCell
      label={tTable("publishedAt")}
      type="date"
      initialValue={current}
      display={current || "×"}
      inputProps={
        isPublished
          ? { max: toLocalDateString(today), required: true }
          : { min: toLocalDateString(tomorrow) }
      }
      hint={isPublished ? undefined : t("scheduleHint")}
      validate={(value) => (isPublished && !value ? t("dateRequired") : null)}
      onSave={(value) =>
        save({
          publishedAt: value
            ? new Date(`${value}T00:00:00`).toISOString()
            : null,
        } as Partial<TrackGroup>)
      }
    />
  );
};

export const ReleaseDateField: React.FC<{ release: TrackGroup }> = ({
  release,
}) => {
  const { t } = useTranslation("translation", {
    keyPrefix: "artistAlbumsTable",
  });
  const save = useSaveRelease(release);
  const current = release.releaseDate?.split("T")[0] ?? "";

  return (
    <InlineEditCell
      label={t("releaseDate")}
      type="date"
      initialValue={current}
      display={current || "×"}
      onSave={(value) =>
        save({
          releaseDate: value ? new Date(value).toISOString() : null,
        } as Partial<TrackGroup>)
      }
    />
  );
};

export const CatalogNumberField: React.FC<{ release: TrackGroup }> = ({
  release,
}) => {
  const { t } = useTranslation("translation", {
    keyPrefix: "artistAlbumsTable",
  });
  const save = useSaveRelease(release);

  return (
    <InlineEditCell
      label={t("catalogNumber")}
      initialValue={release.catalogNumber ?? ""}
      display={release.catalogNumber || "×"}
      onSave={(value) =>
        save({ catalogNumber: value.trim() || null } as Partial<TrackGroup>)
      }
    />
  );
};

export const PriceField: React.FC<{ release: TrackGroup }> = ({ release }) => {
  const { t } = useTranslation("translation", {
    keyPrefix: "artistAlbumsTable",
  });
  const save = useSaveRelease(release);
  const defaultCurrency = useDefaultCurrency();

  return (
    <InlinePriceCell
      label={t("price")}
      cents={release.minPrice}
      currency={release.currency ?? defaultCurrency}
      onSave={(minPrice) => save({ minPrice })}
    />
  );
};

export const VisibilityField: React.FC<{ release: TrackGroup }> = ({
  release,
}) => {
  const { t } = useTranslation("translation", {
    keyPrefix: "artistAlbumsTable",
  });
  const { t: tAlbum } = useTranslation("translation", {
    keyPrefix: "manageAlbum",
  });
  const save = useSaveRelease(release);
  const isPublished = isTrackGroupPublished(release);

  const switchHint = release.isPublic
    ? tAlbum(
        isPublished ? "visibilityPrivateHintPublished" : "visibilityPrivateHint"
      )
    : tAlbum(publicHintKey(release, isPublished));

  return (
    <InlineEditCell
      label={t("visibility")}
      type="select"
      options={[
        { value: "public", label: t("public") },
        { value: "private", label: t("private") },
      ]}
      initialValue={release.isPublic ? "public" : "private"}
      display={release.isPublic ? t("public") : t("private")}
      hint={switchHint}
      onSave={(value) => save({ isPublic: value === "public" })}
    />
  );
};
