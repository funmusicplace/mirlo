import { ArtistButtonLink } from "components/Artist/ArtistButtons";
import ImageWithPlaceholder from "components/common/ImageWithPlaceholder";
import Tooltip from "components/common/Tooltip";
import React from "react";
import { useTranslation } from "react-i18next";
import { FaEdit, FaEye } from "react-icons/fa";
import { Link } from "react-router-dom";
import { useAuthContext } from "state/AuthContext";
import {
  getManageReleaseUrl,
  getReleaseUrl,
  isTrackGroupPublished,
} from "utils/artist";

import LabeledField from "./LabeledField";
import {
  CatalogNumberField,
  PriceField,
  PublishedAtField,
  ReleaseDateField,
  VisibilityField,
} from "./ReleaseInlineFields";

const ReleaseFields: React.FC<{ release: TrackGroup; readOnly?: boolean }> = ({
  release,
  readOnly,
}) => {
  const { user } = useAuthContext();
  const { t } = useTranslation("translation", {
    keyPrefix: "artistAlbumsTable",
  });
  const receivesPayments =
    release.paymentToUserId === user?.id || release.artist?.userId === user?.id;

  return (
    <div className="flex flex-wrap gap-x-6 gap-y-2">
      <LabeledField label={t("publishedAt")}>
        <PublishedAtField release={release} readOnly={readOnly} />
      </LabeledField>
      <LabeledField label={t("releaseDate")}>
        <ReleaseDateField release={release} readOnly={readOnly} />
      </LabeledField>
      <LabeledField label={t("tracks")}>
        <span className="px-1">{release.tracks.length}</span>
      </LabeledField>
      <LabeledField label={t("catalogNumber")}>
        <CatalogNumberField release={release} readOnly={readOnly} />
      </LabeledField>
      <LabeledField label={t("price")}>
        <PriceField release={release} readOnly={readOnly} />
      </LabeledField>
      <LabeledField label={t("visibility")}>
        <VisibilityField release={release} readOnly={readOnly} />
      </LabeledField>
      <LabeledField
        label={
          <Tooltip hoverText={t("managingPaymentsTooltip")}>
            {t("managingPayments")}
          </Tooltip>
        }
      >
        <span className="px-1">{receivesPayments ? t("yes") : t("no")}</span>
      </LabeledField>
    </div>
  );
};

const ReleaseActions: React.FC<{ release: TrackGroup }> = ({ release }) => {
  const { t } = useTranslation("translation", {
    keyPrefix: "artistAlbumsTable",
  });
  const isPublished = isTrackGroupPublished(release);

  return (
    <div className="flex shrink-0 gap-2 max-md:w-full max-md:justify-end">
      <ArtistButtonLink
        to={getManageReleaseUrl(release.artist, release)}
        variant="transparent"
        startIcon={<FaEdit />}
        onlyIcon
      >
        {t("manageAlbum")}
      </ArtistButtonLink>
      {release.artist && (
        <ArtistButtonLink
          to={getReleaseUrl(release.artist, release)}
          variant={isPublished ? "transparent" : "dashed"}
          startIcon={<FaEye />}
          onlyIcon
        >
          {isPublished ? t("viewLive") : t("preview")}
        </ArtistButtonLink>
      )}
    </div>
  );
};

const ManageArtistAlbumRow: React.FC<{
  release: TrackGroup;
  showArtist?: boolean;
  readOnly?: boolean;
}> = ({ release, showArtist, readOnly }) => {
  const { t } = useTranslation("translation", {
    keyPrefix: "artistAlbumsTable",
  });

  return (
    <li className="gap-4 max-md:flex-wrap">
      <div className="flex min-w-0 flex-1 items-start gap-4">
        <ImageWithPlaceholder
          src={release.cover?.sizes?.[120] ?? release.cover?.url?.[0]}
          alt=""
          size={60}
          className="w-[60px] shrink-0"
          square
        />
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <Link
              to={getManageReleaseUrl(release.artist, release)}
              className="font-medium break-words text-(--mi-text-color)! no-underline! hover:underline!"
            >
              {release.title || (
                <span className="italic">{t("untitledRelease")}</span>
              )}
            </Link>
            {showArtist && release.artist?.name && (
              <span className="text-sm text-(--mi-secondary-text-color)">
                {release.artist.name}
              </span>
            )}
          </div>
          <ReleaseFields release={release} readOnly={readOnly} />
        </div>
      </div>
      <ReleaseActions release={release} />
    </li>
  );
};

export default ManageArtistAlbumRow;
