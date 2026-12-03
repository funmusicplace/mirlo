import FormCheckbox from "components/common/FormCheckbox";
import { InputEl } from "components/common/Input";
import { openOutsideLinkAfter } from "components/Merch/IncludesDigitalDownload";
import React from "react";
import { useFormContext } from "react-hook-form";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

const TrackSaleSettings: React.FC<{ trackId: number }> = ({ trackId }) => {
  const { t } = useTranslation("translation", { keyPrefix: "manageAlbum" });
  const { register, watch } = useFormContext<{
    allowIndividualSale: boolean;
    minPrice: string;
  }>();
  const allowIndividualSale = watch("allowIndividualSale");
  const minPriceId = `input-min-price-${trackId}`;

  return (
    <>
      <FormCheckbox
        idPrefix={`${trackId}-`}
        keyName="allowIndividualSale"
        description={
          <span className="max-w-prose">{t("allowSaleDescription")}</span>
        }
      />
      {allowIndividualSale && (
        <div className="mt-2 mb-4 ml-10 max-w-xs">
          <label htmlFor={minPriceId}>{t("minPrice")}</label>
          <InputEl
            id={minPriceId}
            type="number"
            min={0}
            step="0.01"
            {...register("minPrice", { min: 0 })}
          />
        </div>
      )}
      <FormCheckbox
        idPrefix={`${trackId}-`}
        keyName="allowMirloPromo"
        description={
          <span className="max-w-prose">
            <Trans
              t={t}
              i18nKey="allowMirloPromoTrack"
              components={{
                hype: (
                  <Link
                    className={openOutsideLinkAfter}
                    to="/team/posts/236/"
                    target="_blank"
                  ></Link>
                ),
              }}
            />
          </span>
        }
      />
    </>
  );
};

export default TrackSaleSettings;
