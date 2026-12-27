import React from "react";
import Button from "components/common/Button";
import { useCreateMerchMutation } from "queries";
import { useTranslation } from "react-i18next";
import { FaPlus } from "react-icons/fa";
import { useNavigate } from "react-router-dom";
import { once } from "lodash";
import { ArtistButton } from "components/Artist/ArtistButtons";

interface NewAlbumButtonProps extends React.PropsWithChildren {
  artist: Pick<Artist, "id" | "userId">;
  trackGroup?: Pick<TrackGroup, "id" | "title">;
}

export function NewMerchButton(props: NewAlbumButtonProps) {
  const navigate = useNavigate();
  const { t } = useTranslation();

  const { mutateAsync: createMerch, isPending } = useCreateMerchMutation();

  const handleClick = React.useCallback(
    once(async () => {
      const newMerch = await createMerch({
        merch: {
          title: props.trackGroup?.title ?? "",
          artistId: props.artist.id,
          includePurchaseTrackGroupId: props.trackGroup?.id,
        },
      });

      navigate(
        `/manage/artists/${props.artist.id}/merch/${newMerch.result.id}`
      );
    }),
    []
  );

  return (
    <ArtistButton
      size="compact"
      startIcon={<FaPlus />}
      variant="dashed"
      collapsible
      isLoading={isPending}
      onClick={handleClick}
    >
      {props.children ?? t("artist.addNewMerch")}
    </ArtistButton>
  );
}
