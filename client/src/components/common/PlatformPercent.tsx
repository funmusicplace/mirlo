import { useDefaultCurrency } from "queries/instanceSettings";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { estimateStripeFee } from "utils/stripeFees";

import { moneyDisplay } from "./Money";

const PlatformPercent: React.FC<{
  percent: number;
  chosenPrice?: string | number;
  currency?: string;
  artistName?: string;
  alignRight?: boolean;
}> = ({
  percent,
  chosenPrice,
  currency: givenCurrency,
  artistName,
  alignRight = false,
}) => {
  const defaultCurrency = useDefaultCurrency();
  const currency = givenCurrency ?? defaultCurrency;
  const [showTooltip, setShowTooltip] = useState(false);
  const tooltipId = `platform-percent-tooltip-${Math.random().toString(36).substr(2, 9)}`;
  const chosenNumber =
    chosenPrice && isFinite(+chosenPrice) ? Number(chosenPrice) : null;
  const { t } = useTranslation("translation", { keyPrefix: "artist" });

  if (!chosenNumber) {
    return null;
  }

  const amount = (chosenNumber * (100 - percent)) / 100;
  const paymentAmount = estimateStripeFee(chosenNumber);

  return (
    <div className="relative inline-block">
      <button
        id={`${tooltipId}-button`}
        className="w-5 h-5 border-1 rounded-full flex items-center justify-center text-xs font-semibold cursor-pointer p-0 transition-opacity hover:opacity-80"
        style={{
          borderColor: "var(--mi-button-color)",
          color: "var(--mi-button-color)",
          backgroundColor: "var(--mi-button-tint-color)",
        }}
        onClick={() => setShowTooltip(!showTooltip)}
        type="button"
        aria-label={t("helpTooltip") || "Platform percentage information"}
        aria-expanded={showTooltip}
        aria-describedby={showTooltip ? tooltipId : undefined}
      >
        ?
      </button>
      {showTooltip && (
        <div
          id={tooltipId}
          className={`absolute z-10 rounded shadow p-3 text-sm whitespace-normal w-64 top-8 border ${
            alignRight ? "right-0" : "left-0"
          }`}
          role="tooltip"
          style={{
            backgroundColor: "var(--mi-background-color)",
            borderColor: "var(--mi-button-color)",
            color: "var(--mi-text-color)",
          }}
        >
          {t("platformPercent", {
            percent: (100 - percent).toFixed(),
            artistName: artistName ?? "the artist",
            money: moneyDisplay({ amount, currency }),
            mirloCut: moneyDisplay({
              amount: Number(chosenPrice) - amount,
              currency,
            }),
            paymentProcessorCut: moneyDisplay({
              amount: paymentAmount,
              currency,
            }),
          })}
        </div>
      )}
    </div>
  );
};

export default PlatformPercent;
