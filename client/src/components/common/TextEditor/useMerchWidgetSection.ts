import { useQuery } from "@tanstack/react-query";
import { queryMerchList } from "queries/merch";
import { useTranslation } from "react-i18next";

import { CommandSearchSection } from "../CommandSearch/CommandSearch";

const useMerchWidgetSection = ({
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
  onSelect: (merchId: string) => void;
}) => {
  const enabled =
    searching && useBackendSearch && (kind === "all" || kind === "merch");
  const { t } = useTranslation("translation", { keyPrefix: "commandSearch" });
  const { data, isFetching } = useQuery(
    queryMerchList({ title: query, take: 10 }, { enabled })
  );

  const results = enabled ? (data?.results ?? []) : [];
  const sections: CommandSearchSection[] = results.length
    ? [
        {
          category: t("categoryMerch"),
          items: results.map((merch) => ({
            key: `merch-${merch.id}`,
            node: [merch.artist?.name, merch.title].filter(Boolean).join(" · "),
            onSelect: () => onSelect(merch.id),
          })),
        },
      ]
    : [];

  return { sections, isFetching: enabled && isFetching };
};

export default useMerchWidgetSection;
