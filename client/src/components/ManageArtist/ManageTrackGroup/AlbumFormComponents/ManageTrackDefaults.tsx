import styled from "@emotion/styled";
import { ArtistButton } from "components/Artist/ArtistButtons";
import { openOutsideLinkAfter } from "components/Merch/IncludesDigitalDownload";
import { useBulkSetTracksIsPreviewMutation } from "queries/trackGroups";
import React from "react";
import { FormProvider, useForm } from "react-hook-form";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useSnackbar } from "state/SnackbarContext";

import SetLicenseOfAllTracks from "../SetLicenseOfAllTracks";

import SavingInput from "./SavingInput";

interface BulkUpdateTracksProps {
  trackGroup: TrackGroup;
  reload: () => void;
}

const ToggleFormComponent = styled("div")`
  display: flex;
  gap: 1rem;
  align-items: center;
  padding: 1rem 0;
  flex-direction: row;
`;

const ManageTrackDefaults: React.FC<BulkUpdateTracksProps> = ({
  trackGroup,
  reload,
}) => {
  const { t } = useTranslation("translation", { keyPrefix: "manageAlbum" });
  const methods = useForm<TrackGroup>({ defaultValues: trackGroup });
  const snackbar = useSnackbar();
  const { mutate: bulkSetTracksIsPreview } =
    useBulkSetTracksIsPreviewMutation();

  const handleSetAllTracksPreview = (isPreview: boolean) => {
    bulkSetTracksIsPreview(
      { trackGroupId: trackGroup.id, isPreview },
      {
        onSuccess: () => {
          snackbar(t("updatedAllTracks"), { type: "success" });
          reload();
        },
        onError: (e) => {
          console.error("Error updating tracks:", e);
        },
      }
    );
  };

  return (
    <div>
      <FormProvider {...methods}>
        <ToggleFormComponent>
          <SavingInput
            id="input-allow-mirlo-promo"
            type="checkbox"
            formKey="defaultAllowMirloPromo"
            url={`manage/trackGroups/${trackGroup.id}`}
            timer={0}
            width="auto"
          />
          <label htmlFor="input-allow-mirlo-promo">
            <Trans
              t={t}
              i18nKey={"allowMirloPromo"}
              components={{
                hype: (
                  <Link
                    className={openOutsideLinkAfter}
                    to="/team/posts/236/"
                    target="_blank"
                  ></Link>
                ),
              }}
            />
          </label>
        </ToggleFormComponent>
      </FormProvider>
      {(trackGroup.tracks ?? []).length > 0 && (
        <div
          role="group"
          aria-labelledby="heading-apply-to-all-tracks"
          className="border-1 border-(--mi-tint-x-color) px-6 py-5 mt-6"
        >
          <h3 id="heading-apply-to-all-tracks" className="mt-0">
            {t("applyToAllTracks")}
          </h3>
          <div className="flex flex-wrap gap-3 pb-5">
            <ArtistButton
              wrap
              size="compact"
              onClick={() => handleSetAllTracksPreview(true)}
            >
              {t("setAllTracksAsPreview")}
            </ArtistButton>
            <ArtistButton
              wrap
              size="compact"
              variant="dashed"
              onClick={() => handleSetAllTracksPreview(false)}
            >
              {t("setAllTracksAsMustOwn")}
            </ArtistButton>
          </div>
          <SetLicenseOfAllTracks
            tracks={trackGroup.tracks ?? []}
            reload={reload}
          />
        </div>
      )}
    </div>
  );
};

export default ManageTrackDefaults;
