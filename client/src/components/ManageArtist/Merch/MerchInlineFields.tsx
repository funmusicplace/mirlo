import InlineEditCell from "components/ManageArtist/InlineEditCell";
import InlinePriceCell from "components/ManageArtist/InlinePriceCell";
import LabeledField from "components/ManageArtist/LabeledField";
import { useUpdateMerchMutation } from "queries/merch";
import React from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { MERCH_OPTIONS_ID } from "./MerchOptions";
import { toQuantityOrNull } from "./merchQuantity";

const useSaveMerch = (item: Merch) => {
  const { mutateAsync } = useUpdateMerchMutation();
  return (merch: Partial<Merch>) => mutateAsync({ merchId: item.id, merch });
};

const hasOptionStock = (item: Merch) =>
  (item.optionTypes ?? []).some((type) =>
    type.options.some((option) => option.quantityRemaining != null)
  );

export const MerchCatalogNumberField: React.FC<{ item: Merch }> = ({
  item,
}) => {
  const { t } = useTranslation("translation", { keyPrefix: "manageMerch" });
  const save = useSaveMerch(item);
  return (
    <LabeledField label={t("catalogNumber")}>
      <InlineEditCell
        label={t("catalogNumber")}
        initialValue={item.catalogNumber ?? ""}
        display={item.catalogNumber || "×"}
        onSave={(value) =>
          save({ catalogNumber: value.trim() || null } as Partial<Merch>)
        }
      />
    </LabeledField>
  );
};

export const MerchPriceField: React.FC<{ item: Merch }> = ({ item }) => {
  const { t } = useTranslation("translation", { keyPrefix: "manageMerch" });
  const save = useSaveMerch(item);
  return (
    <LabeledField label={t("minimumPrice")}>
      <InlinePriceCell
        label={t("minimumPrice")}
        cents={item.minPrice}
        currency={item.currency}
        onSave={(minPrice) => save({ minPrice })}
      />
    </LabeledField>
  );
};

export const MerchStockField: React.FC<{ item: Merch }> = ({ item }) => {
  const { t } = useTranslation("translation", { keyPrefix: "manageMerch" });
  const save = useSaveMerch(item);

  if (hasOptionStock(item)) {
    return (
      <LabeledField label={t("stock")}>
        <Link to={`${item.id}#${MERCH_OPTIONS_ID}`} className="px-1">
          {t("stockPerOption")}
        </Link>
      </LabeledField>
    );
  }

  return (
    <LabeledField label={t("stock")}>
      <InlineEditCell
        label={t("stock")}
        type="number"
        inputProps={{ min: 0, step: 1 }}
        initialValue={
          item.quantityRemaining == null ? "" : String(item.quantityRemaining)
        }
        display={item.quantityRemaining ?? t("unlimitedStock")}
        hint={t("quantityRemainingDescription")}
        validate={(value) => {
          const quantity = toQuantityOrNull(value);
          return quantity !== null &&
            (quantity < 0 || !Number.isInteger(quantity))
            ? t("stockInvalid")
            : null;
        }}
        onSave={(value) =>
          save({
            quantityRemaining: toQuantityOrNull(value),
          } as Partial<Merch>)
        }
      />
    </LabeledField>
  );
};

export const MerchVisibilityField: React.FC<{ item: Merch }> = ({ item }) => {
  const { t: tTable } = useTranslation("translation", {
    keyPrefix: "artistAlbumsTable",
  });
  const save = useSaveMerch(item);
  return (
    <LabeledField label={tTable("visibility")}>
      <InlineEditCell
        label={tTable("visibility")}
        type="select"
        options={[
          { value: "public", label: tTable("public") },
          { value: "private", label: tTable("private") },
        ]}
        initialValue={item.isPublic ? "public" : "private"}
        display={item.isPublic ? tTable("public") : tTable("private")}
        onSave={(value) => save({ isPublic: value === "public" })}
      />
    </LabeledField>
  );
};
