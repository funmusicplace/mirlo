import { css } from "@emotion/css";
import { useQuery } from "@tanstack/react-query";
import Box from "components/common/Box";
import Button from "components/common/Button";
import FormComponent from "components/common/FormComponent";
import { InputEl } from "components/common/Input";
import { moneyDisplay } from "components/common/Money";
import PurchaseStep from "components/common/Purchase/PurchaseStep";
import { usePurchase } from "components/common/Purchase/usePurchase";
import { SelectEl } from "components/common/Select";
import TextArea from "components/common/TextArea";
import PaymentInputElement from "components/TrackGroup/PaymentInputElement";
import useSubscriberDiscountPercent from "components/TrackGroup/useSubscriberDiscountPercent";
import { queryUserStripeStatus } from "queries";
import React from "react";
import { FormProvider, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { FaChevronRight } from "react-icons/fa";
import { useNavigate } from "react-router-dom";
import { buildCheckoutCompletePath } from "utils/artist";

import { bp } from "../../constants";

import BuyMerchItemDestinations, {
  expandEUDestination,
} from "./BuyMerchItemDestinations";
import IncludesDigitalDownload from "./IncludesDigitalDownload";

export type BuyMerchFormData = {
  quantity: number;
  chosenPrice: number;
  merchOptionIds: string[];
  shippingDestinationId: string;
  message?: string;
};

const getSelectedOptions = (merch: Merch, optionIds: string[]) =>
  merch.optionTypes?.flatMap(({ options }) =>
    options.filter((option) => optionIds.includes(option.id))
  ) ?? [];

const getStockLimit = (
  itemStock: number | null,
  options: MerchOption[]
): number | undefined => {
  const optionStock = options
    .map((option) => option.quantityRemaining)
    .filter((stock) => stock != null);

  if (optionStock.length > 0) {
    return Math.min(...optionStock);
  }
  return itemStock ?? undefined;
};

const getStartingPrice = (merch: Merch) =>
  Math.max(merch.suggestedPrice ?? 0, merch.minPrice ?? 0) / 100;

const BuyMerchItem: React.FC<{
  merch: Merch;
  artist: Artist;
  showTitle?: boolean;
}> = ({ merch, artist }) => {
  const { t } = useTranslation("translation", {
    keyPrefix: "merchDetails",
  });

  const paymentUserId = artist.paymentToUserId ?? artist.userId;
  const { data: stripeAccountStatus } = useQuery(
    queryUserStripeStatus(paymentUserId)
  );
  const currency = artist.user?.currency;

  const minPrice = (merch?.minPrice ?? 0) / 100;
  const startingPrice = getStartingPrice(merch);

  const methods = useForm<BuyMerchFormData>({
    defaultValues: {
      chosenPrice: startingPrice,
      quantity: 1,
      merchOptionIds: [],
    },
  });

  const { formState, setError } = methods;

  const currentPrice = methods.watch("chosenPrice");
  const quantity = methods.watch("quantity");
  const shippingDestination = methods.watch("shippingDestinationId");
  const merchOptionIds = methods.watch("merchOptionIds");
  const navigate = useNavigate();
  const discountPercent = useSubscriberDiscountPercent(artist.id);
  const { checkout, isLoading: isLoadingStripe, startPurchase } = usePurchase();
  const destinations = React.useMemo(
    () => expandEUDestination(merch.shippingDestinations),
    [merch.shippingDestinations]
  );

  const checkoutCompletePath = (buyerEmail?: string) =>
    buildCheckoutCompletePath(artist, {
      purchaseType: "merch",
      merchId: merch.id,
      ...(buyerEmail && { email: buyerEmail }),
    });

  const onSubmit = React.useCallback(
    async (data: BuyMerchFormData) => {
      if (!merch) {
        return;
      }
      const merchOptionIds = (data.merchOptionIds ?? []).filter(Boolean);
      const stockLimit = getStockLimit(
        merch.quantityRemaining,
        getSelectedOptions(merch, merchOptionIds)
      );
      if (
        data.quantity < 1 ||
        (stockLimit !== undefined && data.quantity > stockLimit)
      ) {
        setError("quantity", {
          type: "manual",
          message: t("notEnoughInStockQuantity") ?? "",
        });
        return;
      }

      await startPurchase({
        artistId: artist.id,
        items: [
          {
            type: "merch",
            id: merch.id,
            quantity: data.quantity,
            price: data.chosenPrice
              ? String(Number(data.chosenPrice) * 100)
              : undefined,
            merchOptionIds,
            shippingDestinationId: data.shippingDestinationId,
            message: data.message,
          },
        ],
      });
    },
    [merch, artist.id, startPurchase, setError, t]
  );

  if (!stripeAccountStatus?.chargesEnabled || merch.quantityRemaining === 0) {
    return null;
  }

  const selectedOptions = getSelectedOptions(merch, merchOptionIds);
  const amountAvailable = getStockLimit(
    merch.quantityRemaining,
    selectedOptions
  );
  let price = Number(currentPrice * quantity);
  selectedOptions.forEach((option) => {
    price += (option.additionalPrice * Number(quantity)) / 100;
  });

  price *= 1 - discountPercent / 100;

  destinations.forEach((sd) => {
    if (sd.id === shippingDestination) {
      const otherUnitCount = Number(quantity) - 1;
      const costUnit = sd.costUnit / 100;
      const costExtraUnit = (sd.costExtraUnit * otherUnitCount) / 100;

      price += costUnit + costExtraUnit;
    }
  });

  const exceedsAvailable =
    amountAvailable !== undefined && amountAvailable < Number(quantity);

  return (
    <div className="p-4">
      <PurchaseStep
        checkout={checkout}
        returnUrl={`${window.location.origin}${checkoutCompletePath()}`}
        onSuccess={(buyerEmail) => navigate(checkoutCompletePath(buyerEmail))}
        buttonLabel={t("completePayment") ?? ""}
      >
        <FormProvider {...methods}>
          <form
            onSubmit={methods.handleSubmit(onSubmit)}
            className={css`
              margin-top: -1rem;
            `}
          >
            <div
              className={css`
                @media screen and (min-width: ${bp.medium}px) {
                  display: flex;
                  flex-direction: row;
                }

                > div {
                  width: 49%;
                  margin-right: 1rem;
                  margin-bottom: 0.25rem;
                }
              `}
            >
              <FormComponent>
                <label htmlFor="quantity">{t("howMany")}</label>
                <InputEl
                  {...methods.register("quantity", {
                    min: 1,
                    max: amountAvailable,
                    valueAsNumber: true,
                  })}
                  id="quantity"
                  type="number"
                  min={1}
                  max={amountAvailable}
                />
                {formState.errors.quantity && (
                  <Box variant="warning" compact>
                    {formState.errors.quantity.message}
                  </Box>
                )}
                {exceedsAvailable && (
                  <Box variant="warning" compact>
                    {t("notEnoughInStockQuantity")}
                  </Box>
                )}
              </FormComponent>
            </div>
            <FormComponent>
              <PaymentInputElement
                currency={currency}
                platformPercent={artist.defaultPlatformFee ?? 0}
                artistName={artist.name}
                minPrice={minPrice * 100}
                artistId={artist.id}
              />
            </FormComponent>
            <div
              className={
                "mt-2 pb-2 mb-2 " +
                css`
                  @media screen and (min-width: ${bp.medium}px) {
                    display: flex;
                    flex-direction: row;
                  }

                  border-bottom: 1px solid var(--mi-tint-x-color);
                  > div {
                    width: 49%;
                    margin-right: 1rem;
                  }
                `
              }
            >
              {merch.optionTypes?.map((optionType, idx) => (
                <FormComponent key={optionType.id}>
                  <label htmlFor={`merchOptionIds.${idx}`}>
                    {optionType.required === false
                      ? t("optionalOptionType", { name: optionType.optionName })
                      : optionType.optionName}
                  </label>
                  <SelectEl
                    id={`merchOptionIds.${idx}`}
                    {...methods.register(`merchOptionIds.${idx}`)}
                    required={optionType.required !== false}
                  >
                    <option value="">{t("choose")}</option>

                    {optionType.options
                      .sort((a, b) => {
                        return a.additionalPrice < b.additionalPrice ? -1 : 1;
                      })
                      .map((o) => (
                        <option
                          key={o.name}
                          value={o.id}
                          disabled={
                            o.quantityRemaining !== null
                              ? o.quantityRemaining < quantity
                              : false
                          }
                        >
                          {o.additionalPrice
                            ? t("option", {
                                name: o.name,
                                costUnit: moneyDisplay({
                                  amount: o.additionalPrice / 100,
                                  currency,
                                }),
                              })
                            : o.name}
                        </option>
                      ))}
                  </SelectEl>
                  {formState.errors.merchOptionIds && (
                    <Box
                      variant="warning"
                      className={css`
                        margin-top: 0.5rem;
                      `}
                      compact
                    >
                      {formState.errors.merchOptionIds.message}
                    </Box>
                  )}
                </FormComponent>
              ))}
            </div>
            <BuyMerchItemDestinations
              merch={merch}
              destinations={destinations}
            />
            <div
              className={css`
                border-bottom: 1px solid var(--mi-tint-x-color);
                padding-bottom: 1rem;
                margin-bottom: 2rem;
              `}
            >
              <p
                className={css`
                  margin: 1rem auto;
                  font-weight: bold;
                `}
              >
                {t("orderTotal", {
                  amount: moneyDisplay({
                    amount: price,
                    currency,
                  }),
                })}
              </p>
              <IncludesDigitalDownload merch={merch} artist={artist} />
            </div>

            <FormComponent>
              <label htmlFor="comment">{t("leaveAComment")}</label>
              <TextArea
                id="comment"
                {...methods.register("message")}
                rows={2}
              />
            </FormComponent>

            <div
              className={css`
                display: flex;
                justify-content: flex-end;
                margin-bottom: 2rem;
              `}
            >
              <Button
                disabled={!methods.formState.isValid || exceedsAvailable}
                isLoading={isLoadingStripe}
                size="big"
                rounded
                endIcon={<FaChevronRight />}
              >
                {t("goToCheckOut")}
              </Button>
            </div>
            <div
              className={css`
                margin-top: 1rem;
              `}
            >
              <small>{t("artistCheckoutPage")}</small>
            </div>
          </form>
        </FormProvider>
      </PurchaseStep>
    </div>
  );
};

export default BuyMerchItem;
