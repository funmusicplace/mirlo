import { css } from "@emotion/css";
import { useQuery } from "@tanstack/react-query";
import {
  ArtistButton,
  DANGER_BUTTON_CLASS,
} from "components/Artist/ArtistButtons";
import LoadingBlocks from "components/Artist/LoadingBlocks";
import FormSection from "components/common/FormSection";
import { SideNavLayout } from "components/common/SideNav";
import AlbumForm from "components/ManageArtist/AlbumForm";
import BackToArtistLink from "components/ManageArtist/BackToArtistLink";
import ManageSectionWrapper from "components/ManageArtist/ManageSectionWrapper";
import ManageTrackDefaults from "components/ManageArtist/ManageTrackGroup/AlbumFormComponents/ManageTrackDefaults";
import MoveReleaseToArtist from "components/ManageArtist/ManageTrackGroup/AlbumFormComponents/MoveReleaseToArtist";
import RecommendedTrackGroups from "components/ManageArtist/ManageTrackGroup/AlbumFormComponents/RecommendedTrackGroups";
import ReleaseMerch from "components/ManageArtist/ManageTrackGroup/AlbumFormComponents/ReleaseMerch";
import ReleaseSectionNav, {
  ReleaseSection,
} from "components/ManageArtist/ManageTrackGroup/AlbumFormComponents/ReleaseSectionNav";
import BulkTrackUpload from "components/ManageArtist/ManageTrackGroup/BulkTrackUpload";
import ManageTrackTable from "components/ManageArtist/ManageTrackGroup/ManageTrackTable";
import { ZipDropZone } from "components/ManageArtist/ManageTrackGroup/ZipDropZone";
import DownloadableContent from "components/ManageArtist/Merch/DownloadableContent";
import {
  queryArtist,
  queryManagedTrackGroup,
  useDeleteTrackGroupMutation,
} from "queries";
import React from "react";
import { useTranslation } from "react-i18next";
import { FaTrash } from "react-icons/fa";
import { useNavigate, useParams } from "react-router-dom";
import { useSnackbar } from "state/SnackbarContext";
import { getArtistManageUrl } from "utils/artist";
import { FundraiserFormData } from "utils/fundraiserFormData";

import { bp } from "../../../../../../constants";

export interface TrackGroupFormData extends FundraiserFormData {
  title: string;
  urlSlug?: string;
  minPrice?: string;
  suggestedPrice?: string;
  isGettable?: boolean;
  isPublic?: boolean;
  platformPercent?: string;
  releaseDate?: string;
  publishedAt?: string;
  credits?: string;
  about?: string;
  coverFile?: File[];
  catalogNumber?: string;
  upc?: string;
  trackGroupArtists?: {
    id?: string;
    artistName: string;
    artistId?: number | null;
  }[];
  coverImageAlt?: string;
  coverCredit?: string;
}

const Index: React.FC<{}> = () => {
  const { t } = useTranslation("translation", {
    keyPrefix: "manageAlbum",
  });
  const { t: manageArtistT } = useTranslation("translation", {
    keyPrefix: "manageArtist",
  });
  const snackbar = useSnackbar();
  const navigate = useNavigate();
  const { artistId: artistParamId, trackGroupId: trackGroupParamId } =
    useParams();

  const { data: artist, isPending: isLoading } = useQuery(
    queryArtist({ artistSlug: artistParamId ?? "" })
  );

  const {
    data: trackGroup,
    isPending: isLoadingTrackGroup,
    refetch,
  } = useQuery(queryManagedTrackGroup(Number(trackGroupParamId)));

  const { mutateAsync: deleteTrackGroup, isPending: isDeletingTrackGroup } =
    useDeleteTrackGroupMutation();

  const handleDeleteTrackGroup = React.useCallback(async () => {
    if (!trackGroup || !artist) {
      return;
    }

    const confirmed = window.confirm(
      manageArtistT("deleteTrackGroupConfirm") ?? ""
    );
    if (!confirmed) {
      return;
    }

    try {
      await deleteTrackGroup({
        trackGroupId: trackGroup.id,
      });
      snackbar(manageArtistT("albumDeleted"), { type: "success" });
      navigate(getArtistManageUrl(artist.id) + "/releases");
    } catch (error) {
      console.error(error);
      snackbar(manageArtistT("somethingWentWrong"), { type: "warning" });
    }
  }, [artist, deleteTrackGroup, manageArtistT, navigate, snackbar, trackGroup]);

  if (!artist && isLoading) {
    return <LoadingBlocks />;
  } else if (!artist) {
    return null;
  } else if (!trackGroup && isLoadingTrackGroup) {
    return <LoadingBlocks />;
  } else if (!trackGroup) {
    return null;
  }

  return (
    <ManageSectionWrapper
      className={css`
        padding-top: 2rem !important;

        @media (max-width: ${bp.small}px) {
          padding-top: 1rem !important;
        }
      `}
    >
      <div className="flex flex-col items-start">
        <BackToArtistLink subPage="releases" />
        <h1 className="mt-4">{t(trackGroup ? "editAlbum" : "createAlbum")}</h1>
      </div>
      <SideNavLayout navWidth="12rem" className="mt-6">
        <ReleaseSectionNav />
        <div className="min-w-0">
          {trackGroup.tracks.length === 0 && trackGroup && (
            <FormSection>
              <ZipDropZone
                existingTracksCount={trackGroup?.tracks?.length ?? 0}
                trackGroupId={trackGroup.id}
                artistId={artist.id}
                reload={refetch}
              />
            </FormSection>
          )}
          <AlbumForm
            trackGroup={trackGroup}
            artist={artist}
            reload={() => refetch()}
          />

          <ReleaseSection section="tracks">
            <FormSection>
              <h2>{t("uploadTracks")}</h2>
              <ManageTrackDefaults trackGroup={trackGroup} reload={refetch} />
              {trackGroup && trackGroup?.tracks?.length > 0 && (
                <ManageTrackTable
                  tracks={trackGroup.tracks}
                  editable
                  trackGroupId={trackGroup.id}
                  owned
                  reload={refetch}
                />
              )}
              {trackGroup && (
                <BulkTrackUpload
                  trackgroup={trackGroup}
                  reload={() => refetch()}
                  multiple
                />
              )}
            </FormSection>
          </ReleaseSection>
          <ReleaseSection section="downloads">
            <FormSection>
              <h2>{t("downloadableContent")}</h2>
              <DownloadableContent
                reload={refetch}
                item={trackGroup}
                itemType="release"
              />
            </FormSection>
          </ReleaseSection>
          <ReleaseSection section="merch">
            <FormSection>
              <ReleaseMerch artist={artist} trackGroup={trackGroup} />
            </FormSection>
          </ReleaseSection>
          <ReleaseSection section="recommended">
            <FormSection>
              <RecommendedTrackGroups trackGroupId={trackGroup.id} />
            </FormSection>
          </ReleaseSection>
          <ReleaseSection section="other">
            <MoveReleaseToArtist trackGroup={trackGroup} artist={artist} />
            <ArtistButton
              startIcon={<FaTrash />}
              onClick={() => {
                void handleDeleteTrackGroup();
              }}
              isLoading={isDeletingTrackGroup}
              className={`mt-12 ${DANGER_BUTTON_CLASS}`}
            >
              {manageArtistT("delete")}
            </ArtistButton>
          </ReleaseSection>
        </div>
      </SideNavLayout>
    </ManageSectionWrapper>
  );
};

export default Index;
