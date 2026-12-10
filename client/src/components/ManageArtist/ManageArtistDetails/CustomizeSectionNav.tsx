import SideNav from "components/common/SideNav";
import React from "react";
import { useTranslation } from "react-i18next";
import { useActiveSection } from "utils/useActiveSection";

const SECTIONS = [
  { key: "profile", labelKey: "sectionProfile" },
  { key: "appearance", labelKey: "sectionAppearance" },
  { key: "sales", labelKey: "sectionSales", artistOnly: true },
  { key: "socialWeb", labelKey: "sectionSocialWeb" },
  { key: "tabs", labelKey: "sectionTabs", artistOnly: true },
  { key: "layout", labelKey: "sectionLayout", artistOnly: true },
  { key: "messages", labelKey: "sectionMessages", artistOnly: true },
  { key: "team", labelKey: "sectionTeam", artistOnly: true },
  {
    key: "labels",
    labelKey: "sectionLabels",
    artistOnly: true,
    ownerOnly: true,
  },
  { key: "export", labelKey: "sectionExport", artistOnly: true },
  { key: "danger", labelKey: "sectionDanger", ownerOnly: true },
] as const;

export type CustomizeSectionKey = (typeof SECTIONS)[number]["key"];

export const customizeSectionId = (key: CustomizeSectionKey) =>
  `customize-${key}`;

export const customizeSections = (artist: Artist, hasOwnerRights: boolean) => {
  const isArtist = artist.type !== "LISTENER";
  const isOwner = hasOwnerRights && artist.type !== "LABEL";
  return SECTIONS.filter(
    (section) =>
      (!("artistOnly" in section) || isArtist) &&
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
