import { profileHasAnyCapability } from "utils/profileCapabilities";

export type TabId = "roster" | "releases" | "posts" | "support" | "merch";

export interface TabConfig {
  id: TabId;
  label: string;
  visible: boolean;
  to: string;
  onClick?: () => void;
  navLinkId?: string;
}

export const TAB_IDS: TabId[] = [
  "roster",
  "releases",
  "posts",
  "support",
  "merch",
];

export const TAB_CAPABILITIES: Record<TabId, ProfileCapability[]> = {
  roster: ["roster"],
  releases: ["releases"],
  posts: ["posts"],
  support: ["support", "tips"],
  merch: ["merch"],
};

export const MANAGE_TAB_PATHS: Record<TabId, string> = {
  roster: "roster",
  releases: "releases",
  posts: "posts",
  support: "tiers",
  merch: "merch",
};

export const profileHasTab = (
  profile: Pick<Artist, "capabilities">,
  tabId: TabId
) => profileHasAnyCapability(profile, TAB_CAPABILITIES[tabId]);

export const tabsForProfile = <T extends { id: TabId }>(
  tabs: T[],
  profile: Pick<Artist, "capabilities">
) => tabs.filter((tab) => profileHasTab(profile, tab.id));

export function sortTabsByOrder<T extends { id: TabId }>(
  tabs: T[],
  tabOrder: TabId[] | undefined
): T[] {
  if (!tabOrder) return tabs;
  return [...tabs].sort((a, b) => {
    const aPos = tabOrder.indexOf(a.id);
    const bPos = tabOrder.indexOf(b.id);
    return (
      (aPos === -1 ? tabs.length : aPos) - (bPos === -1 ? tabs.length : bPos)
    );
  });
}

export const manageTabIdsForProfile = (
  profile: Pick<Artist, "capabilities" | "properties">
) =>
  sortTabsByOrder(
    tabsForProfile(
      TAB_IDS.map((id) => ({ id })),
      profile
    ),
    profile.properties?.tabOrder
  ).map((tab) => tab.id);
