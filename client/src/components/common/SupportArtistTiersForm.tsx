import { css } from "@emotion/css";
import { ArtistButton } from "components/Artist/ArtistButtons";
import LoadingBlocks from "components/Artist/LoadingBlocks";
import SwitchTierConfirmation from "components/Artist/SwitchTierConfirmation";
import { isEmpty } from "lodash";
import { useDefaultCurrency } from "queries/instanceSettings";
import React from "react";
import { FormProvider, Controller, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import api from "services/api";
import useErrorHandler from "services/useErrorHandler";
import { useAuthContext } from "state/AuthContext";
import { useSnackbar } from "state/SnackbarContext";
import useGetArtistSubscriptionTiers from "utils/useGetArtistSubscriptionTiers";

import FormComponent from "./FormComponent";
import { InputEl } from "./Input";
import { moneyDisplay } from "./Money";
import PurchaseElements from "./Purchase/PurchaseElements";
import { useSubscriptionCheckout } from "./Purchase/useSubscriptionCheckout";
import { useSpamChallenge } from "./SpamChallenge";
import SupportArtistPopUpTiers from "./SupportArtistPopUpTiers";

const SupportArtistTiersForm: React.FC<{
  artist: Pick<Artist, "id" | "name" | "userId" | "urlSlug">;
  onFinishedSubscribing?: (val: boolean) => void;
  excludeDefault?: boolean;
}> = ({ artist, onFinishedSubscribing, excludeDefault }) => {
  const { t } = useTranslation("translation", { keyPrefix: "artist" });
  const {
    challenge: spamChallenge,
    token: cfTurnstile,
    reset: resetSpamChallenge,
  } = useSpamChallenge("mt-4");

  const { user, refreshLoggedInUser } = useAuthContext();
  const [isCheckingForSubscription, setIsCheckingForSubscription] =
    React.useState(false);

  const snackbar = useSnackbar();
  const errorHandler = useErrorHandler();

  const {
    data: artistDetails,
    tiers: options,
    currentTier,
    refetch,
  } = useGetArtistSubscriptionTiers(artist.urlSlug);

  const methods = useForm<{
    tier: {
      id: number;
      name: string;
      description: string;
      isDefaultTier: boolean;
      currency: string;
      minAmount: number;
      interval: "MONTH" | "YEAR";
    };
    monthlyContribution: boolean;
    email: string;
  }>({
    defaultValues: {
      monthlyContribution: true,
      tier: currentTier,
    },
  });

  const {
    checkout,
    isLoading: isStartingPurchase,
    startPurchase,
    handlePurchaseComplete,
    returnUrl,
  } = useSubscriptionCheckout({ artist, refresh: refetch });

  const currentSubscription = user?.artistUserSubscriptions?.find(
    (sub) =>
      sub.artistSubscriptionTier.artistId === artist.id &&
      !sub.artistSubscriptionTier.isDefaultTier
  );
  const [switchingTo, setSwitchingTo] =
    React.useState<ArtistSubscriptionTier | null>(null);
  const isFreeOnTier = (tierId: number) =>
    !!currentSubscription &&
    !currentSubscription.isPaid &&
    currentSubscription.artistSubscriptionTierId === tierId;

  const subscribeToTier = async () => {
    const tier = methods.getValues("tier");
    if (!tier.isDefaultTier && currentSubscription && !isFreeOnTier(tier.id)) {
      setSwitchingTo(options.find((option) => option.id === tier.id) ?? null);
      return;
    }
    try {
      setIsCheckingForSubscription(true);
      const email = methods.getValues("email");
      if (!tier.isDefaultTier) {
        await startPurchase({
          artistId: artist.id,
          items: [{ type: "subscription", tierId: tier.id }],
          email: user ? undefined : email,
        });
        return;
      } else {
        await api.post(`artists/${artist.id}/follow`, {
          email,
          cfTurnstile: cfTurnstile.current,
        });
      }
      if (!user) {
        snackbar(t("verificationEmailSent"), { type: "success" });
      }
    } catch (e) {
      resetSpamChallenge();
      errorHandler(e);
    } finally {
      setIsCheckingForSubscription(false);
      refreshLoggedInUser();
      onFinishedSubscribing?.(false);
    }
  };

  const value = methods.watch("tier");

  const effectiveOptions = excludeDefault
    ? options.filter((option) => !option.isDefaultTier)
    : options;

  const singleOption =
    effectiveOptions.length === 1 ? effectiveOptions[0] : null;

  const defaultCurrency = useDefaultCurrency();
  const currency = artistDetails?.user?.currency ?? defaultCurrency;

  React.useEffect(() => {
    if (singleOption && value?.id !== singleOption.id) {
      methods.setValue(
        "tier",
        {
          ...singleOption,
          currency,
          minAmount: singleOption.minAmount ?? 0,
        },
        { shouldDirty: false }
      );
    }
  }, [singleOption, currency, value?.id, methods]);

  if (checkout) {
    return (
      <PurchaseElements
        checkout={checkout}
        returnUrl={returnUrl}
        onSuccess={handlePurchaseComplete}
        buttonLabel={t("letsSupport") ?? ""}
      />
    );
  }

  if (switchingTo && currentSubscription) {
    return (
      <>
        <p className="mb-3 font-bold">
          {t("switchTierTitle", { tierName: switchingTo.name })}
        </p>
        <SwitchTierConfirmation
          tier={switchingTo}
          currentSubscription={currentSubscription}
          currency={currency}
          onCancel={() => setSwitchingTo(null)}
          onSwitched={() => {
            setSwitchingTo(null);
            refetch();
            refreshLoggedInUser();
            onFinishedSubscribing?.(false);
          }}
          startCheckout={() => {
            setSwitchingTo(null);
            startPurchase({
              artistId: artist.id,
              items: [{ type: "subscription", tierId: switchingTo.id }],
            });
          }}
        />
      </>
    );
  }

  const noErrors =
    methods.formState.isValid || isEmpty(methods.formState.errors);

  const isSubscribedToCurrentTier =
    value &&
    currentTier &&
    value.id === currentTier.id &&
    !isFreeOnTier(value.id);

  let buttonLabel: string;
  if (isSubscribedToCurrentTier) {
    buttonLabel = value.isDefaultTier
      ? t("youAreFollowingThisArtist", { artistName: artist.name })
      : t("youAreAlreadySubscribed");
  } else if (!value) {
    buttonLabel = t("chooseToContinue");
  } else if (value.isDefaultTier) {
    buttonLabel = t("followArtist", { artistName: artist.name });
  } else {
    buttonLabel = t(
      value.interval === "MONTH"
        ? "continueWithPriceMonthly"
        : "continueWithPriceYearly",
      {
        amount: moneyDisplay({
          amount: value.minAmount / 100,
          currency: value.currency,
        }),
      }
    );
  }

  return (
    <>
      {!artistDetails && <LoadingBlocks rows={1} margin="1rem" />}
      <FormProvider {...methods}>
        {!singleOption && (
          <Controller
            name="tier"
            control={methods.control}
            render={({ ...props }) => (
              <SupportArtistPopUpTiers
                {...props}
                currency={currency}
                options={effectiveOptions}
              />
            )}
          />
        )}

        {!user && (
          <FormComponent>
            {t("email")}
            <InputEl {...methods.register("email")} type="email" required />
          </FormComponent>
        )}
      </FormProvider>

      <ArtistButton
        onClick={() => subscribeToTier()}
        isLoading={isCheckingForSubscription || isStartingPurchase}
        disabled={!noErrors || !value || isSubscribedToCurrentTier}
        wrap
        className={css`
          width: 100% !important;
          margin-top: 0.25rem;
        `}
      >
        {buttonLabel}
      </ArtistButton>

      {value && !value.isDefaultTier && (
        <div
          className={css`
            margin-top: 1rem;

            small {
              display: block;
              margin-bottom: 0.5rem;
            }
          `}
        >
          <small>{t("artistCheckoutPage")}</small>
        </div>
      )}

      {spamChallenge}
    </>
  );
};

export default SupportArtistTiersForm;
