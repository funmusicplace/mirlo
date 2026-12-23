import { useQuery } from "@tanstack/react-query";
import { queryUserStripeStatus } from "queries";
import React from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import api from "services/api";

import BackingThisProject from "./BackingThisProject";
import PurchaseOrDownloadAlbum from "./PurchaseOrDownloadAlbumModal";

const BackOrIsBacking: React.FC<{ trackGroup: TrackGroup; artist: Artist }> = ({
  trackGroup,
  artist,
}) => {
  const { t } = useTranslation("translation", { keyPrefix: "trackGroupCard" });
  const { data: stripeAccountStatus, isFetching } = useQuery(
    queryUserStripeStatus(
      trackGroup.paymentToUserId ?? artist.paymentToUserId ?? artist.userId
    )
  );
  const [isLoading, setIsLoading] = React.useState<boolean>(true);
  const [paymentStatus, setPaymentStatus] = React.useState<string | null>(null);
  const [paymentIntentAmount, setPaymentIntentAmount] = React.useState<
    number | null
  >(null);
  const [searchParams, setSearchParams] = useSearchParams();

  const setupIntent = searchParams.get("setup_intent");

  const callback = async (
    setupIntent: string | null,
    stripeAccountId: string
  ) => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      params.append("setupIntent", setupIntent || "");
      params.append("stripeAccountId", stripeAccountId);
      const response = await api.get<{
        status: string;
        paymentIntentAmount: number | null;
      }>(`stripe/setupIntentStatus?${params.toString()}`);
      setPaymentStatus(response.result.status);
      setPaymentIntentAmount(response.result.paymentIntentAmount);
      setSearchParams({});
    } catch (e) {
      console.error("Error fetching setup intent status:", e);
    } finally {
      setIsLoading(false);
    }
  };

  React.useEffect(() => {
    if (setupIntent && stripeAccountStatus?.stripeAccountId) {
      callback(setupIntent, stripeAccountStatus.stripeAccountId);
    } else if (!isFetching && !setupIntent) {
      setIsLoading(false);
    }
  }, [
    artist.id,
    trackGroup.id,
    setupIntent,
    isFetching,
    stripeAccountStatus?.stripeAccountId,
  ]);

  return (
    <>
      {isLoading && <div>{t("loading")}</div>}
      {!isLoading && (
        <>
          {paymentStatus === "succeeded" &&
            paymentIntentAmount &&
            trackGroup.fundraiser && (
              <BackingThisProject
                amount={paymentIntentAmount}
                currency={trackGroup.currency}
                fundraiser={trackGroup.fundraiser}
                platformPercent={trackGroup.platformPercent}
                artistName={trackGroup.artist?.name}
              />
            )}
          {!paymentStatus && (
            <PurchaseOrDownloadAlbum flex trackGroup={trackGroup} />
          )}
        </>
      )}
    </>
  );
};

export default BackOrIsBacking;
