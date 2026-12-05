import React from "react";
import { useCreateTrackGroupMutation } from "queries";
import { useTranslation } from "react-i18next";
import { FaPlus } from "react-icons/fa";
import { useNavigate } from "react-router-dom";
import { once } from "lodash";
import { v4 as uuid } from "uuid";
import { ArtistButton } from "components/Artist/ArtistButtons";
import { TEMPORARY_SLUG_PREFIX } from "../../constants";

interface NewAlbumButtonProps extends React.PropsWithChildren {
  artist: Pick<Artist, "id" | "userId">;
  onlyIcon?: boolean;
}

export function useCreateNewAlbum(artistId: number) {
  const navigate = useNavigate();
  const { mutateAsync: createTrackGroup, isPending } =
    useCreateTrackGroupMutation();

  const createNewAlbum = React.useMemo(
    () =>
      once(async () => {
        const newAlbum = await createTrackGroup({
          trackGroup: {
            title: "",
            urlSlug: `${TEMPORARY_SLUG_PREFIX}-new-album-${uuid()}`,
            artistId,
          },
        });

        navigate(`/manage/artists/${artistId}/release/${newAlbum.result.id}`);
      }),
    [artistId, createTrackGroup, navigate]
  );

  return { createNewAlbum, isPending };
}

export function NewAlbumButton({
  artist,
  onlyIcon,
  children,
}: NewAlbumButtonProps) {
  const { t } = useTranslation();
  const { createNewAlbum, isPending } = useCreateNewAlbum(artist.id);

  return (
    <ArtistButton
      size="compact"
      startIcon={<FaPlus />}
      variant="dashed"
      collapsible
      onlyIcon={onlyIcon}
      isLoading={isPending}
      onClick={createNewAlbum}
    >
      {children ?? t("artist.addNewAlbum")}
    </ArtistButton>
  );
}
