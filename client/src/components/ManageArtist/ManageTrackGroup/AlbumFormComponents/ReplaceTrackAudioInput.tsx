import { css } from "@emotion/css";
import { ArtistButton } from "components/Artist/ArtistButtons";
import LoadingSpinner from "components/common/LoadingSpinner";
import Tooltip from "components/common/Tooltip";
import React from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { FaUpload } from "react-icons/fa";
import api from "services/api";
import { useSnackbar } from "state/SnackbarContext";
import { formatAcceptList } from "utils/uploadFormats";
import useJobStatusCheck from "utils/useJobStatusCheck";

export const ACCEPTED_AUDIO =
  "audio/flac,audio/wav,audio/x-flac,audio/x-wav,audio/aac,audio/aiff,audio/x-m4a," +
  ".flac,.wav,.aif,.aiff,.aac,.m4a";
export interface FormData {
  trackFile: FileList;
}

const ReplaceTrackAudioInput: React.FC<{
  trackId: number;
  isDisabled?: boolean;
  reload: () => void;
  showLabel?: boolean;
}> = ({ trackId, isDisabled, showLabel }) => {
  const { t } = useTranslation("translation", { keyPrefix: "manageAlbum" });
  const snackbar = useSnackbar();

  const { register, getValues } = useForm<FormData>({
    mode: "onChange",
  });
  const [isSaving, setIsSaving] = React.useState(false);
  const { setUploadJobs } = useJobStatusCheck({
    reload: () => {
      snackbar(t("updatedTrack"), { type: "success" });
      setIsSaving(false);
    },
  });

  const onSave = React.useCallback(async () => {
    try {
      setIsSaving(true);
      const formData = getValues();
      if (formData.trackFile.length > 0) {
        const jobInfo = await api.uploadFile(`manage/tracks/${trackId}/audio`, [
          formData.trackFile[0],
        ]);
        const jobId = jobInfo.result.jobId;
        setUploadJobs([{ jobId, jobStatus: "waiting" }]);
      } else {
      }
    } catch (e) {
      console.error(e);
      setIsSaving(false);
    }
  }, [setUploadJobs, snackbar, t, trackId]);

  const tooltipText = `${t("replaceTrackAudio")}. ${t("acceptedFormats", {
    formats: formatAcceptList(ACCEPTED_AUDIO),
  })}`;

  const { ref: registerFileRef, ...fileField } = register("trackFile", {
    onChange: onSave,
  });
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  if (showLabel) {
    return (
      <Tooltip hoverText={tooltipText}>
        <ArtistButton
          type="button"
          variant="dashed"
          size="compact"
          startIcon={<FaUpload />}
          isLoading={isSaving}
          disabled={isSaving || isDisabled}
          onClick={() => fileInputRef.current?.click()}
          className="h-8 max-md:h-(--mi-touch-target-min)"
        >
          {t("replaceTrackAudio")}
        </ArtistButton>
        <input
          type="file"
          hidden
          tabIndex={-1}
          disabled={isSaving || isDisabled}
          accept={ACCEPTED_AUDIO}
          {...fileField}
          ref={(element) => {
            registerFileRef(element);
            fileInputRef.current = element;
          }}
        />
      </Tooltip>
    );
  }

  return (
    <Tooltip hoverText={tooltipText}>
      <label
        htmlFor={`track.${trackId}`}
        className={css`
          width: 2rem;
          cursor: pointer;
          height: 2rem;
          display: flex;
          justify-content: center;
          align-items: center;
          border-radius: var(--mi-border-radius);

          &:focus-within {
            outline: 2px solid currentColor;
            outline-offset: 2px;
          }
        `}
      >
        {isSaving && <LoadingSpinner />}
        {!isSaving && <FaUpload />}
        <input
          disabled={isSaving || isDisabled}
          type="file"
          className="sr-only"
          aria-label={t("replaceTrackAudio")}
          id={`track.${trackId}`}
          {...fileField}
          ref={registerFileRef}
          accept={ACCEPTED_AUDIO}
        />
      </label>
    </Tooltip>
  );
};

export default ReplaceTrackAudioInput;
