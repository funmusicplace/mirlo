import { useQuery } from "@tanstack/react-query";
import {
  PublicFundraiserListItem,
  queryPublicFundraisers,
} from "queries/fundraisers";
import { useTranslation } from "react-i18next";

import { CommandSearchSection } from "./CommandSearch";

const useFundraiserSearchSection = ({
  query,
  kind,
  searching,
  useBackendSearch,
  onSelect,
}: {
  query: string;
  kind: string;
  searching: boolean;
  useBackendSearch: boolean;
  onSelect: (fundraiser: PublicFundraiserListItem) => void;
}) => {
  const enabled =
    searching && useBackendSearch && (kind === "all" || kind === "fundraiser");
  const { t } = useTranslation("translation", { keyPrefix: "commandSearch" });
  const { data, isFetching } = useQuery(
    queryPublicFundraisers({ name: query, take: 10 }, { enabled })
  );

  const results = enabled ? (data?.results ?? []) : [];
  const sections: CommandSearchSection[] = results.length
    ? [
        {
          category: t("categoryFundraisers"),
          items: results.map((fundraiser) => ({
            key: `fundraiser-${fundraiser.id}`,
            node: [fundraiser.artist?.name, fundraiser.name]
              .filter(Boolean)
              .join(" · "),
            onSelect: () => onSelect(fundraiser),
          })),
        },
      ]
    : [];

  return { sections, isFetching: enabled && isFetching };
};

export default useFundraiserSearchSection;
