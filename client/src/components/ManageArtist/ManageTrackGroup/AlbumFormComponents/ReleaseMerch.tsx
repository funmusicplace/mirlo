import { useQuery } from "@tanstack/react-query";
import { ArtistButton } from "components/Artist/ArtistButtons";
import AutoComplete from "components/common/AutoComplete";
import FormComponent from "components/common/FormComponent";
import LoadingSpinner from "components/common/LoadingSpinner";
import { NewMerchButton } from "components/ManageArtist/Merch/NewMerchButton";
import { queryManagedArtistMerch, useUpdateMerchMutation } from "queries";
import React from "react";
import { useTranslation } from "react-i18next";
import { FaTimes } from "react-icons/fa";
import { Link } from "react-router-dom";
import useErrorHandler from "services/useErrorHandler";
import { useSnackbar } from "state/SnackbarContext";
import { getArtistManageMerchUrl } from "utils/artist";

const ReleaseMerch: React.FC<{
  artist: Pick<Artist, "id" | "userId">;
  trackGroup: Pick<TrackGroup, "id" | "title">;
}> = ({ artist, trackGroup }) => {
  const { t } = useTranslation("translation", { keyPrefix: "manageAlbum" });
  const snackbar = useSnackbar();
  const errorHandler = useErrorHandler();
  const { data: { results } = {} } = useQuery(
    queryManagedArtistMerch({ artistId: artist.id })
  );
  const { mutateAsync: updateMerch, isPending } = useUpdateMerchMutation();
  const allMerch = results ?? [];
  const merch = allMerch.filter(
    (m) => m.includePurchaseTrackGroupId === trackGroup.id
  );

  const setIncludedRelease = async (
    merchId: string,
    trackGroupId: number | null
  ) => {
    try {
      await updateMerch({
        merchId,
        merch: { includePurchaseTrackGroupId: trackGroupId },
      });
      snackbar(t("releaseMerchUpdated"), { type: "success" });
    } catch (e) {
      errorHandler(e);
    }
  };

  const getMerchOptions = (searchString: string) =>
    allMerch
      .filter(
        (m) =>
          m.includePurchaseTrackGroupId !== trackGroup.id &&
          (m.title ?? "").toLowerCase().includes(searchString.toLowerCase())
      )
      .slice(0, 10)
      .map((m) => ({
        id: m.id,
        name: m.title || t("untitledMerch"),
        description: m.includePurchaseTrackGroupId
          ? t("merchIncludesOtherRelease")
          : undefined,
      }));

  return (
    <>
      <h2>{t("releaseMerchHeading")}</h2>
      <p>{t("releaseMerchDescription")}</p>
      {merch.length > 0 && (
        <ul className="mb-4">
          {merch.map((m) => (
            <li key={m.id} className="flex items-center gap-2">
              <Link to={getArtistManageMerchUrl(artist.id, m.id)}>
                {m.title || t("untitledMerch")}
              </Link>
              <ArtistButton
                size="compact"
                variant="dashed"
                startIcon={<FaTimes />}
                aria-label={t("removeReleaseMerch", {
                  title: m.title || t("untitledMerch"),
                })}
                onClick={() => setIncludedRelease(m.id, null)}
              />
            </li>
          ))}
        </ul>
      )}
      <FormComponent>
        <label htmlFor="input-release-merch">{t("addExistingMerch")}</label>
        <div className="flex items-center">
          <AutoComplete
            id="input-release-merch"
            ariaDescribedBy="hint-release-merch"
            placeholder={t("typeMerchName")}
            getOptions={getMerchOptions}
            onSelect={(val) => {
              if (typeof val === "object" && typeof val.id === "string") {
                void setIncludedRelease(val.id, trackGroup.id);
              }
            }}
          />
          {isPending && <LoadingSpinner size="small" />}
        </div>
        <small id="hint-release-merch">{t("addExistingMerchHint")}</small>
      </FormComponent>
      <NewMerchButton artist={artist} trackGroup={trackGroup}>
        {t("createReleaseMerch")}
      </NewMerchButton>
    </>
  );
};

export default ReleaseMerch;
