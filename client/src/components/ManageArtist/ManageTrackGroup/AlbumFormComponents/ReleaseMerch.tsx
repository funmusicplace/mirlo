import { useQuery } from "@tanstack/react-query";
import { NewMerchButton } from "components/ManageArtist/Merch/NewMerchButton";
import { queryManagedArtistMerch } from "queries";
import React from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { getArtistManageMerchUrl } from "utils/artist";

const ReleaseMerch: React.FC<{
  artist: Pick<Artist, "id" | "userId">;
  trackGroup: Pick<TrackGroup, "id" | "title">;
}> = ({ artist, trackGroup }) => {
  const { t } = useTranslation("translation", { keyPrefix: "manageAlbum" });
  const { data: { results } = {} } = useQuery(
    queryManagedArtistMerch({ artistId: artist.id })
  );
  const merch =
    results?.filter((m) => m.includePurchaseTrackGroupId === trackGroup.id) ??
    [];

  return (
    <>
      <h2>{t("releaseMerch")}</h2>
      <p>{t("releaseMerchDescription")}</p>
      {merch.length > 0 && (
        <ul className="mb-4">
          {merch.map((m) => (
            <li key={m.id}>
              <Link to={getArtistManageMerchUrl(artist.id, m.id)}>
                {m.title || t("untitledMerch")}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <NewMerchButton artist={artist} trackGroup={trackGroup}>
        {t("createReleaseMerch")}
      </NewMerchButton>
    </>
  );
};

export default ReleaseMerch;
