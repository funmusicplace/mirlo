import React from "react";
import { useTranslation } from "react-i18next";
import api from "services/api";

import UploadImageField from "../../UploadImageField";

const TrackImageField: React.FC<{
  track: Track;
  reload: () => Promise<void> | void;
  disabled?: boolean;
  describedBy?: string;
}> = ({ track, reload, disabled, describedBy }) => {
  const { t } = useTranslation("translation", { keyPrefix: "manageAlbum" });
  const { t: tTrack } = useTranslation("translation", {
    keyPrefix: "trackDetails",
  });

  const upload = React.useCallback(
    async (file: File) => {
      const { result } = await api.uploadFile(
        `manage/tracks/${track.id}/image`,
        [file]
      );
      return result;
    },
    [track.id]
  );

  const remove = React.useCallback(async () => {
    await api.delete(`manage/tracks/${track.id}/image`);
    await reload();
  }, [track.id, reload]);

  const imageUrl = track.image?.sizes?.[600];

  return (
    <UploadImageField
      inputId={`input-image-${track.id}`}
      disabled={disabled}
      describedBy={describedBy}
      imageUrl={
        imageUrl ? `${imageUrl}?updatedAt=${track.image?.updatedAt}` : undefined
      }
      upload={upload}
      remove={remove}
      onProcessed={reload}
      alt={tTrack("trackImageAlt", { title: track.title })}
      horizontal
      maxWidth="160px"
      height="160px"
      width="160px"
      maxDimensions="1500x1500"
      maxSize="15mb"
      imageTypeDescription={t("aTrackImage")}
    />
  );
};

export default TrackImageField;
