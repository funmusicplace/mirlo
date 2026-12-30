import { centsDisplay } from "components/common/Money";
import React from "react";
import { useTranslation } from "react-i18next";

import InlineEditCell from "./InlineEditCell";

const parseAmountToCents = (raw: string): number | null => {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100);
};

const InlinePriceCell: React.FC<{
  label: string;
  cents?: number | null;
  currency?: string;
  onSave: (cents: number) => Promise<unknown>;
  readOnly?: boolean;
}> = ({ label, cents, currency, onSave, readOnly }) => {
  const { t } = useTranslation("translation", { keyPrefix: "inlineEdit" });

  return (
    <InlineEditCell
      label={label}
      readOnly={readOnly}
      type="number"
      inputProps={{ min: 0, step: "0.01" }}
      initialValue={cents == null ? "" : String(cents / 100)}
      display={cents == null ? "×" : centsDisplay(cents, currency)}
      validate={(value) =>
        parseAmountToCents(value) === null ? t("priceMustBeZeroOrMore") : null
      }
      onSave={(value) => onSave(parseAmountToCents(value) ?? 0)}
    />
  );
};

export default InlinePriceCell;
