import { describe, expect, test } from "vitest";

import {
  ARTIST_CAPABILITIES,
  LABEL_CAPABILITIES,
  LISTENER_CAPABILITIES,
} from "../../test/mocks";

import { TabConfig, tabsForProfile } from "./artistTabs";
import { profileCanSell } from "./profileCapabilities";

const TABS: TabConfig[] = [
  { id: "roster", label: "Roster", visible: true, to: "roster" },
  { id: "releases", label: "Releases", visible: true, to: "releases" },
  { id: "posts", label: "Posts", visible: true, to: "posts" },
  { id: "support", label: "Support", visible: true, to: "support" },
  { id: "merch", label: "Merch", visible: true, to: "merch" },
];

const tabIds = (capabilities?: ProfileCapability[]) =>
  tabsForProfile(TABS, { capabilities }).map((tab) => tab.id);

describe("tabsForProfile", () => {
  test("keeps only the posts tab for a listener profile", () => {
    expect(tabIds(LISTENER_CAPABILITIES)).toEqual(["posts"]);
  });

  test("keeps every tab but the roster for an artist profile", () => {
    expect(tabIds(ARTIST_CAPABILITIES)).toEqual([
      "releases",
      "posts",
      "support",
      "merch",
    ]);
  });

  test("keeps the roster for a label profile", () => {
    expect(tabIds(LABEL_CAPABILITIES)).toContain("roster");
  });

  test("shows the support tab to a tip-only profile", () => {
    expect(tabIds(["tips"])).toEqual(["support"]);
  });

  test("hides every tab when capabilities are missing", () => {
    expect(tabIds(undefined)).toEqual([]);
  });
});

describe("profileCanSell", () => {
  test("is false for a listener profile and true for an artist", () => {
    expect(profileCanSell({ capabilities: LISTENER_CAPABILITIES })).toBe(false);
    expect(profileCanSell({ capabilities: ARTIST_CAPABILITIES })).toBe(true);
  });
});
