import { useQuery } from "@tanstack/react-query";
import Box from "components/common/Box";
import { ButtonProps } from "components/common/Button";
import Modal from "components/common/Modal";
import PurchaseModal from "components/common/Purchase/PurchaseModal";
import { useSubscriptionCheckout } from "components/common/Purchase/useSubscriptionCheckout";
import { queryArtist } from "queries";
import { useDefaultCurrency } from "queries/instanceSettings";
import React from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";
import api from "services/api";
import useErrorHandler from "services/useErrorHandler";
import { useAuthContext } from "state/AuthContext";
import { useSnackbar } from "state/SnackbarContext";
import { getArtistAllTiersUrl } from "utils/artist";

import { ArtistButton, ArtistButtonLink } from "./ArtistButtons";
import ArtistVariableSupport from "./ArtistVariableSupport";
import ChangePaymentMethodButton from "./ChangePaymentMethodButton";
import SubscriptionCancelledNotice, {
  isSubscriptionCancelled,
} from "./SubscriptionCancelledNotice";
import SwitchTierModal from "./SwitchTierModal";

export const getUserSubscriptionToTier = (
  user: LoggedInUser | null | undefined,
  tier: ArtistSubscriptionTier
) =>
  user?.artistUserSubscriptions?.find(
    (sub) => sub.artistSubscriptionTier.id === tier.id
  );

export const isUserSubscribedToTier = (
  user: LoggedInUser | null | undefined,
  tier: ArtistSubscriptionTier
) => !!getUserSubscriptionToTier(user, tier);

const SubscriptionTierActions: React.FC<{
  subscriptionTier: ArtistSubscriptionTier;
  layout?: "page" | "card";
  supportButton?: { size?: ButtonProps["size"]; className?: string };
}> = ({ subscriptionTier, layout = "card", supportButton }) => {
  const { t } = useTranslation("translation", { keyPrefix: "artist" });
  const { user, refreshLoggedInUser } = useAuthContext();
  const snackbar = useSnackbar();
  const { artistId } = useParams();
  const { data: artist, refetch: refresh } = useQuery(
    queryArtist({ artistSlug: artistId })
  );
  const errorHandler = useErrorHandler();
  const defaultCurrency = useDefaultCurrency();

  const {
    checkout,
    isLoading: isCheckingForSubscription,
    startPurchase,
    reset,
    handlePurchaseComplete,
    returnUrl,
  } = useSubscriptionCheckout({ artist, refresh });

  const [isConfirmingSwitch, setIsConfirmingSwitch] = React.useState(false);
  const [isConfirmingCancel, setIsConfirmingCancel] = React.useState(false);

  const cancelSubscription = async (keepFollowing: boolean) => {
    try {
      await api.delete(`artists/${subscriptionTier.artistId}/subscribe`, {
        keepFollowing,
        tierId: subscriptionTier.id,
      });
      snackbar(t("subscriptionCancelled"), { type: "success" });
      setIsConfirmingCancel(false);
      refresh();
      refreshLoggedInUser();
    } catch (e) {
      errorHandler(e);
    }
  };

  if (!artist) {
    return null;
  }

  const isSubscribedToTier = isUserSubscribedToTier(user, subscriptionTier);

  const currentSubscription = getUserSubscriptionToTier(user, subscriptionTier);

  const hasFailedPayment =
    currentSubscription?.artistUserSubscriptionCharges?.[0]?.transaction
      ?.paymentStatus === "FAILED";

  const isCancelled = isSubscriptionCancelled(currentSubscription);
  const isFreeOnTier = !!currentSubscription && !currentSubscription.isPaid;

  const hasOtherPaidTiers = artist.subscriptionTiers.some(
    (tier) => !tier.isDefaultTier && tier.id !== subscriptionTier.id
  );

  const otherTierSubscription = user?.artistUserSubscriptions?.find(
    (sub) =>
      sub.artistSubscriptionTier.artistId === artist.id &&
      sub.artistSubscriptionTier.id !== subscriptionTier.id &&
      !sub.artistSubscriptionTier.isDefaultTier
  );
  const isSubscribedToArtist = !!otherTierSubscription;

  return (
    <>
      {((!isSubscribedToTier && !isSubscribedToArtist) ||
        isCancelled ||
        isFreeOnTier) && (
        <ArtistVariableSupport tier={subscriptionTier} button={supportButton} />
      )}
      {(isSubscribedToTier || isSubscribedToArtist) && (
        <div
          className={
            "flex gap-3 flex-col " +
            (layout === "page" ? "items-start" : "items-center justify-center")
          }
        >
          {user && isSubscribedToArtist && !isSubscribedToTier && (
            <ArtistButton
              onClick={() => setIsConfirmingSwitch(true)}
              isLoading={isCheckingForSubscription}
            >
              {t("chooseThisSubscription")}
            </ArtistButton>
          )}
          {user && isSubscribedToTier && !isCancelled && (
            <ArtistButton
              onClick={() => setIsConfirmingCancel(true)}
              variant="outlined"
            >
              {t(
                layout === "page" ? "manageSubscription" : "cancelSubscription"
              )}
            </ArtistButton>
          )}
          {layout === "card" &&
            user &&
            isSubscribedToTier &&
            !isCancelled &&
            currentSubscription?.isPaid && (
              <ChangePaymentMethodButton
                subscriptionId={currentSubscription.id}
                onUpdated={refresh}
              />
            )}
          {user && isSubscribedToTier && (
            <SubscriptionCancelledNotice
              subscription={currentSubscription}
              className={"text-sm " + (layout === "page" ? "" : "text-center")}
            />
          )}
          {hasFailedPayment && (
            <Box
              variant="warning"
              className="flex flex-col items-start gap-3 text-sm"
            >
              {t("subscriptionPaymentFailed")}
              <ArtistButton
                onClick={() => setIsConfirmingCancel(true)}
                variant="outlined"
              >
                {t("cancelSubscription")}
              </ArtistButton>
            </Box>
          )}
          <p>
            {isSubscribedToTier &&
              t("thankYouForSupporting", { artistName: artist.name })}
          </p>
        </div>
      )}
      {otherTierSubscription && (
        <SwitchTierModal
          open={isConfirmingSwitch}
          onClose={() => setIsConfirmingSwitch(false)}
          tier={subscriptionTier}
          currentSubscription={otherTierSubscription}
          currency={artist.user?.currency ?? defaultCurrency}
          onSwitched={() => {
            refresh();
            refreshLoggedInUser();
          }}
          startCheckout={() =>
            startPurchase({
              artistId: subscriptionTier.artistId,
              items: [{ type: "subscription", tierId: subscriptionTier.id }],
            })
          }
        />
      )}
      <PurchaseModal
        onClose={reset}
        checkout={checkout}
        returnUrl={returnUrl}
        onSuccess={handlePurchaseComplete}
        title={t("support") ?? ""}
        buttonLabel={t("letsSupport") ?? ""}
      />
      <Modal
        open={isConfirmingCancel}
        onClose={() => setIsConfirmingCancel(false)}
        size="small"
      >
        <div className="flex flex-col gap-3">
          <p>{t("cancelSubscriptionConfirm")}</p>
          {layout === "page" && hasOtherPaidTiers && (
            <ArtistButtonLink
              variant="outlined"
              to={getArtistAllTiersUrl(artist)}
            >
              {t("changeTier")}
            </ArtistButtonLink>
          )}
          <ArtistButton
            variant="outlined"
            onClick={() => cancelSubscription(false)}
          >
            {t("unsubscribeEntirely")}
          </ArtistButton>
          <ArtistButton onClick={() => cancelSubscription(true)}>
            {t("stopPaymentsKeepFollowing")}
          </ArtistButton>
          <ArtistButton onClick={() => setIsConfirmingCancel(false)}>
            {t("nevermind")}
          </ArtistButton>
        </div>
      </Modal>
    </>
  );
};

export default SubscriptionTierActions;
