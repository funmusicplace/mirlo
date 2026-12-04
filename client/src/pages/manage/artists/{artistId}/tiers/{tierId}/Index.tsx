import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArtistButton,
  DANGER_BUTTON_CLASS,
} from "components/Artist/ArtistButtons";
import LoadingBlocks from "components/Artist/LoadingBlocks";
import BackToArtistLink from "components/ManageArtist/BackToArtistLink";
import SubscriptionForm from "components/ManageArtist/SubscriptionForm";
import {
  queryManagedArtist,
  queryManagedArtistSubscriptionTier,
  useDeleteSubscriptionTierMutation,
} from "queries";
import React from "react";
import { useTranslation } from "react-i18next";
import { FaTrash } from "react-icons/fa";
import { useNavigate, useParams } from "react-router-dom";
import { useSnackbar } from "state/SnackbarContext";
import { getArtistManageTiersUrl } from "utils/artist";

const Index: React.FC = () => {
  const { artistId, tierId } = useParams();
  const { t } = useTranslation("translation", {
    keyPrefix: "subscriptionForm",
  });
  const { t: manageArtistT } = useTranslation("translation", {
    keyPrefix: "manageArtist",
  });
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const snackbar = useSnackbar();

  const { data: artist } = useQuery(queryManagedArtist(Number(artistId)));

  const { data: tier, isLoading } = useQuery(
    queryManagedArtistSubscriptionTier({
      artistId: Number(artistId),
      tierId: Number(tierId),
    })
  );

  const { mutateAsync: deleteTier, isPending: isDeletingTier } =
    useDeleteSubscriptionTierMutation();

  const handleReload = async () => {
    await queryClient.invalidateQueries({
      queryKey: queryManagedArtistSubscriptionTier({
        artistId: Number(artistId),
        tierId: Number(tierId),
      }).queryKey,
    });
  };

  const handleDeleteTier = React.useCallback(async () => {
    if (!tier || !artist) {
      return;
    }

    const confirmed = window.confirm(t("deleteTierConfirm") ?? "");
    if (!confirmed) {
      return;
    }

    try {
      await deleteTier({ artistId: artist.id, tierId: tier.id });
      snackbar(t("tierDeleted"), { type: "success" });
      navigate(getArtistManageTiersUrl(artist.id));
    } catch (error) {
      console.error(error);
      snackbar(manageArtistT("somethingWentWrong"), { type: "warning" });
    }
  }, [artist, deleteTier, manageArtistT, navigate, snackbar, t, tier]);

  if (isLoading || !artist) {
    return <LoadingBlocks rows={5} />;
  }

  return (
    <div className="p-4">
      <BackToArtistLink subPage="tiers" />
      <h1 className="text-xl font-bold mb-6!">
        {tier?.name || t("newSubscriptionTier")}
      </h1>
      <SubscriptionForm artist={artist} existing={tier} reload={handleReload} />
      {tier && !tier.isDefaultTier && (
        <ArtistButton
          startIcon={<FaTrash />}
          onClick={() => {
            void handleDeleteTier();
          }}
          isLoading={isDeletingTier}
          className={`mt-12 ${DANGER_BUTTON_CLASS}`}
        >
          {manageArtistT("delete")}
        </ArtistButton>
      )}
    </div>
  );
};

export default Index;
