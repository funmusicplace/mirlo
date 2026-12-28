import { useQuery } from "@tanstack/react-query";
import { ArtistButton } from "components/Artist/ArtistButtons";
import { moneyDisplay } from "components/common/Money";
import PurchaseModal from "components/common/Purchase/PurchaseModal";
import { usePurchase } from "components/common/Purchase/usePurchase";
import { queryCataloguePrice, queryUserStripeStatus } from "queries";
import { useDefaultCurrency } from "queries/instanceSettings";
import React from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { buildCheckoutCompletePath } from "utils/artist";

const MIN_CATALOGUE_RELEASES = 2;

const PurchaseCatalogueButton: React.FC<{ artist: Artist }> = ({ artist }) => {
  const { t } = useTranslation("translation", { keyPrefix: "artist" });
  const navigate = useNavigate();
  const { checkout, isLoading, startPurchase, reset } = usePurchase();
  const { data } = useQuery(queryCataloguePrice({ artistId: artist.id }));
  const { data: stripeAccountStatus } = useQuery(
    queryUserStripeStatus(artist.userId)
  );
  const floorPrice = data?.price ?? 0;
  const releaseCount = data?.releaseCount ?? 0;

  const defaultCurrency = useDefaultCurrency();
  const purchaseCatalogue = React.useCallback(async () => {
    await startPurchase({
      artistId: artist.id,
      items: [{ type: "catalogue", price: String(floorPrice) }],
    });
  }, [artist, floorPrice, startPurchase]);

  if (
    !artist.user ||
    !floorPrice ||
    releaseCount < MIN_CATALOGUE_RELEASES ||
    !stripeAccountStatus?.chargesEnabled ||
    artist.purchaseEntireCatalogEnabled === false
  ) {
    return null;
  }

  const currency = artist.user.currency ?? defaultCurrency;
  const amount = moneyDisplay({ amount: floorPrice / 100, currency });
  const title = t("purchaseEntireCatalogue", { amount });

  const completePath = (buyerEmail?: string) =>
    buildCheckoutCompletePath(artist, {
      purchaseType: "catalogue",
      ...(buyerEmail && { email: buyerEmail }),
    });

  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
      <span>
        <strong>{t("fullCatalogue")}</strong>
        {" · "}
        {amount}
      </span>
      <ArtistButton
        variant="outlined"
        size="compact"
        type="button"
        isLoading={isLoading}
        onClick={purchaseCatalogue}
        aria-label={t("buyFullCatalogueLabel", { amount })}
      >
        {t("buyFullCatalogue")}
      </ArtistButton>
      <PurchaseModal
        onClose={reset}
        checkout={checkout}
        returnUrl={`${window.location.origin}${completePath()}`}
        onSuccess={(buyerEmail) => navigate(completePath(buyerEmail))}
        title={title}
        buttonLabel={t("completePayment")}
      />
    </div>
  );
};

export default PurchaseCatalogueButton;
