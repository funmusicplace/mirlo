import { css } from "@emotion/css";
import SideNav from "components/common/SideNav";
import React from "react";
import { useTranslation } from "react-i18next";
import {
  profileHasAnyCapability,
  SELLING_CAPABILITIES,
} from "utils/profileCapabilities";
import { useActiveSection } from "utils/useActiveSection";

import { bp } from "../../../constants";

const SECTIONS = [
  { key: "profile", labelKey: "sectionProfile" },
  { key: "appearance", labelKey: "sectionAppearance" },
  {
    key: "sales",
    labelKey: "sectionSales",
    requiresAnyOf: SELLING_CAPABILITIES,
  },
  { key: "socialWeb", labelKey: "sectionSocialWeb" },
  { key: "tabs", labelKey: "sectionTabs", requiresAnyOf: ["releases"] },
  { key: "layout", labelKey: "sectionLayout", requiresAnyOf: ["releases"] },
  {
    key: "messages",
    labelKey: "sectionMessages",
    requiresAnyOf: SELLING_CAPABILITIES,
  },
  { key: "team", labelKey: "sectionTeam", requiresAnyOf: ["team"] },
  {
    key: "labels",
    labelKey: "sectionLabels",
    requiresAnyOf: ["labelMembership"],
    ownerOnly: true,
  },
  {
    key: "export",
    labelKey: "sectionExport",
    requiresAnyOf: ["catalogExport"],
  },
  { key: "danger", labelKey: "sectionDanger", ownerOnly: true },
] as const satisfies readonly {
  key: string;
  labelKey: string;
  requiresAnyOf?: readonly ProfileCapability[];
  ownerOnly?: boolean;
}[];

const firstItemOffset = css`
  @media screen and (min-width: ${Number(bp.medium) + 1}px) {
    li:first-child {
      margin-top: 1.5rem;
    }
  }
`;

export type CustomizeSectionKey = (typeof SECTIONS)[number]["key"];

export const customizeSectionId = (key: CustomizeSectionKey) =>
  `customize-${key}`;

export const customizeSections = (artist: Artist, hasOwnerRights: boolean) => {
  const isOwner = hasOwnerRights && artist.type !== "LABEL";
  return SECTIONS.filter(
    (section) =>
      (!("requiresAnyOf" in section) ||
        profileHasAnyCapability(artist, section.requiresAnyOf)) &&
      (!("ownerOnly" in section) || isOwner)
  );
};

const CustomizeSectionNav: React.FC<{
  sections: ReturnType<typeof customizeSections>;
}> = ({ sections }) => {
  const { t } = useTranslation("translation", { keyPrefix: "artistForm" });
  const { activeId } = useActiveSection(
    sections.map((section) => customizeSectionId(section.key))
  );

  return (
    <SideNav
      ariaLabel={t("sectionsNav")}
      topOffset="5rem"
      className={firstItemOffset}
      items={sections.map((section) => ({
        key: section.key,
        label: t(section.labelKey),
        href: `#${customizeSectionId(section.key)}`,
        isActive: customizeSectionId(section.key) === activeId,
      }))}
    />
  );
};

export default CustomizeSectionNav;
