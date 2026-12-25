import { useTranslation } from "react-i18next";

export type SearchKind =
  "all" | "track" | "trackGroup" | "artist" | "label" | "merch" | "fundraiser";

export type ProfileFilter = "any" | "subscriptions" | "fundraiser";

export const everywhereOnlyKinds: SearchKind[] = [
  "artist",
  "label",
  "merch",
  "fundraiser",
];

const profileKinds: SearchKind[] = ["artist", "label"];

export const filtersProfiles = (kind: SearchKind) =>
  profileKinds.includes(kind);

export const profileFlags = (kind: SearchKind, filter: ProfileFilter) => ({
  hasSubscriptions: filtersProfiles(kind) && filter === "subscriptions",
  hasFundraiser: filtersProfiles(kind) && filter === "fundraiser",
});

export const searchPageHref = (
  search: string,
  kind: SearchKind,
  profile: ProfileFilter
) => {
  const params = new URLSearchParams({ search });
  if (kind !== "all") params.set("kind", kind);
  if (filtersProfiles(kind) && profile !== "any") {
    params.set("profile", profile);
  }
  return `/search?${params}`;
};

export const useSearchFilterOptions = () => {
  const { t } = useTranslation("translation", { keyPrefix: "headerSearch" });
  const { t: tShared } = useTranslation("translation", {
    keyPrefix: "commandSearch",
  });
  return {
    kindLabel: tShared("filterLabelKind"),
    kindOptions: [
      { value: "all", label: tShared("kindAll") },
      { value: "track", label: t("tracks") },
      { value: "trackGroup", label: t("albums") },
      { value: "artist", label: t("artists") },
      { value: "label", label: t("labels") },
      { value: "merch", label: tShared("categoryMerch") },
      { value: "fundraiser", label: tShared("categoryFundraisers") },
    ],
    profileLabel: tShared("filterLabelProfile"),
    profileOptions: [
      { value: "any", label: tShared("profileAny") },
      { value: "subscriptions", label: tShared("profileWithSubscriptions") },
      { value: "fundraiser", label: tShared("profileHasFundraiser") },
    ],
  };
};
