import { ArtistButton } from "components/Artist/ArtistButtons";
import { TrackData } from "components/ManageArtist/utils";
import React from "react";
import { useFieldArray, useFormContext } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { FaPlus } from "react-icons/fa";

import TrackArtistFormFields from "../TrackArtistFormFields";

const TrackArtistsFields: React.FC<{ releaseArtistName: string }> = ({
  releaseArtistName,
}) => {
  const { t } = useTranslation("translation", { keyPrefix: "manageAlbum" });
  const { control } = useFormContext<{
    trackArtists: TrackData["trackArtists"];
  }>();
  const {
    fields: trackArtists,
    append,
    remove,
  } = useFieldArray({ control, name: "trackArtists" });

  return (
    <>
      {trackArtists.map((artist, artistIndex) => (
        <TrackArtistFormFields
          artistIndex={artistIndex}
          key={artist.id}
          onRemove={remove}
          releaseArtistName={releaseArtistName}
        />
      ))}
      <ArtistButton
        onClick={() =>
          append({
            artistName: "",
            order: trackArtists.length,
            appearsAs: "CREDITS_ONLY",
          })
        }
        type="button"
        size="compact"
        startIcon={<FaPlus />}
        variant="dashed"
        className="mt-4"
      >
        {t("addNewArtist")}
      </ArtistButton>
    </>
  );
};

export default TrackArtistsFields;
