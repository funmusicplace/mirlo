import styled from "@emotion/styled";
import { ArtistButton } from "components/Artist/ArtistButtons";
import { InputEl } from "components/common/Input";
import React from "react";
import { useFormContext } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { FaTimes } from "react-icons/fa";
import { fmtMSS } from "utils/tracks";

import { bp } from "../../../../constants";
import SelectTrackPreview from "../../SelectTrackPreview";

import ReplaceTrackAudioInput from "./ReplaceTrackAudioInput";

const HeaderRow = styled.tr`
  && > td {
    vertical-align: top;
    padding-top: 1rem;
    padding-bottom: 1rem;
    border-top: 3px solid var(--mi-button-color);
  }

  @media screen and (max-width: ${bp.medium}px) {
    && {
      margin-bottom: 0;
      border-bottom: 0;
    }

    && > td {
      border-top: 0;
    }

    && > td:first-of-type {
      border-top: 3px solid var(--mi-button-color);
    }
  }
`;

const TrackEditHeaderRow: React.FC<{
  track: Track;
  isSaving: boolean;
  reload: () => void;
  onClose: () => void;
}> = ({ track, isSaving, reload, onClose }) => {
  const { t } = useTranslation("translation", { keyPrefix: "manageAlbum" });
  const { t: tTable } = useTranslation("translation", {
    keyPrefix: "manageTrackTable",
  });
  const { register } = useFormContext<{ title: string }>();
  const trackId = track.id;

  return (
    <HeaderRow>
      <td />
      <td>
        <label htmlFor={`input-title-${trackId}`} className="sr-only">
          {tTable("titleColumn")}
        </label>
        <InputEl
          {...register("title")}
          id={`input-title-${trackId}`}
          aria-describedby={`hint-title-${trackId}`}
          disabled={isSaving}
        />
        <small id={`hint-title-${trackId}`} className="block">
          {tTable("originalFilename", {
            filename: track.audio?.originalFilename,
          })}
        </small>
      </td>
      <td>
        <label htmlFor={`input-status-${trackId}`} className="sr-only">
          {tTable("status")}
        </label>
        <SelectTrackPreview
          statusKey="status"
          id={`input-status-${trackId}`}
          disabled={isSaving}
        />
      </td>
      <td className="alignRight">
        <span className="inline-flex h-10 items-center">
          {track.audio?.duration && fmtMSS(+track.audio.duration)}
        </span>
      </td>
      <td>
        <div className="flex h-10 items-center justify-end gap-2">
          <ReplaceTrackAudioInput
            trackId={trackId}
            reload={reload}
            isDisabled={isSaving}
            showLabel
          />
          <ArtistButton
            size="compact"
            onClick={onClose}
            type="button"
            aria-label={t("closeTrackEditing")}
            square
            variant="dashed"
            startIcon={<FaTimes />}
            disabled={isSaving}
          />
        </div>
      </td>
    </HeaderRow>
  );
};

export default TrackEditHeaderRow;
