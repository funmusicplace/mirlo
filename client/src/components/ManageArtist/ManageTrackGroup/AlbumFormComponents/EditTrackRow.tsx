import styled from "@emotion/styled";
import { useQuery } from "@tanstack/react-query";
import SettingsSection from "components/common/SettingsSection";
import { PanelSideNav } from "components/common/SideNav";
import TextArea from "components/common/TextArea";
import { TrackData } from "components/ManageArtist/utils";
import { queryManagedTrackGroup } from "queries";
import React from "react";
import { DefaultValues, useForm, FormProvider } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";
import api from "services/api";
import { useSnackbar } from "state/SnackbarContext";
import { isSingleTrackRelease } from "utils/tracks";
import { useActiveSection } from "utils/useActiveSection";
import { useReleaseArtistName } from "utils/useReleaseArtistName";

import { bp } from "../../../../constants";
import ManageTrackLicense from "../ManageTrackLicense";

import ShowRawID3Data from "./ShowRawID3Data";
import TrackArtistsFields from "./TrackArtistsFields";
import TrackEditHeaderRow from "./TrackEditHeaderRow";
import TrackEditSaveBar from "./TrackEditSaveBar";
import TrackIdentifierFields from "./TrackIdentifierFields";
import TrackImageField from "./TrackImageField";
import TrackSaleSettings from "./TrackSaleSettings";

export interface FormData {
  title: string;
  status: "preview" | "must-own";
  licenseId: number | null;
  isrc: string;
  iswc: string;
  lyrics: string;
  description: string;
  allowIndividualSale: boolean;
  minPrice: string;
  allowMirloPromo: boolean;
  trackArtists: TrackData["trackArtists"];
}

const toFormValues = (track: Track): DefaultValues<FormData> => ({
  title: track.title,
  trackArtists: track.trackArtists,
  status: track.isPreview ? "preview" : "must-own",
  licenseId: track.licenseId,
  isrc: track.isrc ?? "",
  iswc: track.iswc ?? "",
  allowMirloPromo: track.allowMirloPromo,
  lyrics: track.lyrics,
  description: track.description,
  minPrice: `${track.minPrice !== undefined ? track.minPrice / 100 : "0"}`,
  allowIndividualSale: track.allowIndividualSale,
});

const PanelRow = styled.tr`
  @media screen and (max-width: ${bp.medium}px) {
    && {
      border-top: 0;
    }
  }
`;

const PanelCell = styled.td`
  && {
    display: table-cell;
    padding: 0;
    border: 0;
  }

  @media screen and (max-width: ${bp.medium}px) {
    && {
      display: block;
    }
  }
`;

const Panel = styled.fieldset`
  width: 100%;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
  background: var(--mi-background-color);
`;

const PanelBody = styled.div`
  display: grid;
  grid-template-columns: 11rem minmax(0, 1fr);

  @media screen and (max-width: ${bp.medium}px) {
    grid-template-columns: minmax(0, 1fr);
  }
`;

const NavColumn = styled.div`
  border-right: 1px solid var(--mi-tint-x-color);
  background: var(--mi-tint-color);

  @media screen and (max-width: ${bp.medium}px) {
    display: contents;
  }
`;

const EditTrackRow: React.FC<{
  track: Track;
  onCancelEditing: () => void;
  reload: () => void;
}> = ({ track, onCancelEditing: cancelEditing, reload }) => {
  const [isSaving, setIsSaving] = React.useState(false);
  const { t } = useTranslation("translation", { keyPrefix: "manageAlbum" });
  const { t: tTable } = useTranslation("translation", {
    keyPrefix: "manageTrackTable",
  });
  const { trackGroupId } = useParams();
  const { data: trackGroup } = useQuery(
    queryManagedTrackGroup(Number(trackGroupId))
  );
  const { releaseArtistName: formatReleaseArtistName } = useReleaseArtistName();
  const releaseArtistName = trackGroup
    ? formatReleaseArtistName(trackGroup)
    : "";
  const snackbar = useSnackbar();
  const trackId = track.id;

  const methods = useForm<FormData>({ defaultValues: toFormValues(track) });
  const { register, reset, handleSubmit } = methods;

  const onCancelEditing = React.useCallback(() => {
    reset(toFormValues(track));
    cancelEditing();
  }, [reset, track, cancelEditing]);

  const onSave = React.useCallback(
    async (formData: FormData) => {
      try {
        setIsSaving(true);
        await api.put<Partial<Track>, { track: Track }>(
          `manage/tracks/${trackId}`,
          {
            title: formData.title,
            trackArtists: formData.trackArtists,
            isrc: formData.isrc,
            iswc: formData.iswc,
            lyrics: formData.lyrics,
            description: formData.description,
            allowMirloPromo: formData.allowMirloPromo,
            isPreview: formData.status === "preview",
            allowIndividualSale: formData.allowIndividualSale,
            minPrice: formData.minPrice
              ? Number(formData.minPrice) * 100
              : undefined,
            licenseId: formData.licenseId ? Number(formData.licenseId) : null,
          }
        );
        onCancelEditing();
        snackbar(t("updatedTrack"), { type: "success" });
      } catch (e) {
        console.error(e);
      } finally {
        setIsSaving(false);
        reload();
      }
    },
    [onCancelEditing, reload, snackbar, t, trackId]
  );

  const isSingle = !!trackGroup && isSingleTrackRelease(trackGroup);
  const sectionTitles = {
    artists: tTable("listedArtists"),
    settings: t("trackSettings"),
    ...(isSingle ? {} : { image: t("trackImage") }),
    text: t("lyricsAndDescription"),
    license: t("license"),
    identifiers: t("identifiers"),
    id3: t("id3Data"),
  };
  const sectionKeys = Object.keys(
    sectionTitles
  ) as (keyof typeof sectionTitles)[];
  const sectionId = (key: keyof typeof sectionTitles) =>
    `track-${trackId}-${key}`;
  const { activeId: activeSectionId, pinSection } = useActiveSection(
    sectionKeys.map(sectionId)
  );

  return (
    <FormProvider {...methods}>
      <TrackEditHeaderRow
        track={track}
        isSaving={isSaving}
        reload={reload}
        onClose={onCancelEditing}
      />
      <PanelRow>
        <PanelCell colSpan={99}>
          <Panel disabled={isSaving} aria-label={track.title || undefined}>
            <PanelBody>
              <NavColumn>
                <PanelSideNav
                  ariaLabel={t("trackSectionsNav")}
                  items={sectionKeys.map((key) => ({
                    key,
                    label: sectionTitles[key],
                    href: `#${sectionId(key)}`,
                    onClick: () => pinSection(sectionId(key)),
                    isActive: sectionId(key) === activeSectionId,
                  }))}
                />
              </NavColumn>
              <div className="min-w-0 p-6 max-md:px-4">
                <SettingsSection
                  id={sectionId("artists")}
                  title={sectionTitles.artists}
                >
                  <TrackArtistsFields releaseArtistName={releaseArtistName} />
                </SettingsSection>
                <SettingsSection
                  id={sectionId("settings")}
                  title={sectionTitles.settings}
                >
                  <TrackSaleSettings trackId={trackId} />
                </SettingsSection>
                {!isSingle && (
                  <SettingsSection
                    id={sectionId("image")}
                    title={sectionTitles.image}
                  >
                    <TrackImageField
                      track={track}
                      reload={reload}
                      describedBy={`hint-image-${trackId}`}
                    />
                    <small
                      id={`hint-image-${trackId}`}
                      className="mt-3 block max-w-prose"
                    >
                      {t("trackImageHint")}
                    </small>
                  </SettingsSection>
                )}
                <SettingsSection
                  id={sectionId("text")}
                  title={sectionTitles.text}
                >
                  <div className="grid gap-6 lg:grid-cols-2">
                    <div>
                      <label htmlFor={`input-lyrics-${trackId}`}>
                        {t("lyrics")}
                      </label>
                      <TextArea
                        id={`input-lyrics-${trackId}`}
                        {...register("lyrics")}
                        className="w-full"
                        rows={8}
                      />
                    </div>
                    <div>
                      <label htmlFor={`input-description-${trackId}`}>
                        {t("description")}
                      </label>
                      <TextArea
                        id={`input-description-${trackId}`}
                        {...register("description")}
                        className="w-full"
                        rows={8}
                      />
                    </div>
                  </div>
                </SettingsSection>
                <SettingsSection
                  id={sectionId("license")}
                  title={sectionTitles.license}
                >
                  <ManageTrackLicense
                    id={`input-license-${trackId}`}
                    label={sectionTitles.license}
                  />
                </SettingsSection>
                <SettingsSection
                  id={sectionId("identifiers")}
                  title={sectionTitles.identifiers}
                >
                  <div className="grid gap-6 lg:grid-cols-2">
                    <TrackIdentifierFields trackId={trackId} />
                  </div>
                </SettingsSection>
                <SettingsSection
                  id={sectionId("id3")}
                  title={sectionTitles.id3}
                >
                  <ShowRawID3Data track={track} />
                </SettingsSection>
              </div>
            </PanelBody>
            <TrackEditSaveBar
              isSaving={isSaving}
              onCancel={onCancelEditing}
              onSave={handleSubmit(onSave)}
            />
          </Panel>
        </PanelCell>
      </PanelRow>
    </FormProvider>
  );
};

export default EditTrackRow;
