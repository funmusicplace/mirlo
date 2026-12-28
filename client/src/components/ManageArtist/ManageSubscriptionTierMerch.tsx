import { useQuery } from "@tanstack/react-query";
import FormComponent from "components/common/FormComponent";
import { xor } from "lodash";
import { queryManagedArtistMerch } from "queries";
import React from "react";
import { useTranslation } from "react-i18next";
import api from "services/api";
import useErrorHandler from "services/useErrorHandler";

const ManageSubscriptionTierMerch: React.FC<{
  tier: ArtistSubscriptionTier;
  artistId: number;
  reload: () => void;
}> = ({ tier, artistId, reload }) => {
  const { t } = useTranslation("translation", { keyPrefix: "manageArtist" });
  const errorHandler = useErrorHandler();
  const { data: { results: merch = [] } = {} } = useQuery(
    queryManagedArtistMerch({ artistId })
  );
  const [selected, setSelected] = React.useState(
    tier.merch?.map((m) => m.merchId) ?? []
  );
  const url = `manage/artists/${artistId}/subscriptionTiers/${tier.id}/merch`;

  const toggle = async (merchId: string) => {
    try {
      if (selected.includes(merchId)) {
        await api.delete(`${url}?merchId=${merchId}`);
      } else {
        await api.post(url, { merchId });
      }
      setSelected((prev) => xor(prev, [merchId]));
      reload();
    } catch (e) {
      errorHandler(e);
    }
  };

  return (
    <FormComponent>
      <label>{t("subscriptionTierMerch")}</label>
      <small className="block mb-2">
        {tier.collectAddress
          ? t("subscriptionTierMerchHint")
          : t("subscriptionTierMerchNeedsAddress")}
      </small>
      {tier.collectAddress && (
        <div className="border border-(--mi-darken-xx-background-color) rounded divide-y divide-(--mi-darken-xx-background-color)">
          {merch.length === 0 && (
            <div className="p-3 text-center">{t("noMerch")}</div>
          )}
          {merch.map((m) => {
            const hasOptions = (m.optionTypes?.length ?? 0) > 0;
            return (
              <label
                key={m.id}
                className="flex items-center gap-3 p-2 font-normal! cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={selected.includes(m.id)}
                  disabled={hasOptions && !selected.includes(m.id)}
                  onChange={() => toggle(m.id)}
                  className="w-4 h-4 cursor-pointer"
                />
                <span className="flex-1 truncate">{m.title}</span>
                {hasOptions && (
                  <small>{t("subscriptionTierMerchHasOptions")}</small>
                )}
              </label>
            );
          })}
        </div>
      )}
    </FormComponent>
  );
};

export default ManageSubscriptionTierMerch;
