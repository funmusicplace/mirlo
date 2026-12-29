import SideNav from "components/common/SideNav";
import React from "react";
import { useTranslation } from "react-i18next";
import { useActiveSection } from "utils/useActiveSection";

const SECTIONS = [
  { key: "publishing", labelKey: "sectionPublishing" },
  { key: "details", labelKey: "keyDetails" },
  { key: "artwork", labelKey: "artwork" },
  { key: "pricing", labelKey: "priceAndSuch" },
  { key: "about", labelKey: "aboutTheAlbum" },
  { key: "fundraiser", labelKey: "sectionFundraiser" },
  { key: "tracks", labelKey: "uploadTracks" },
  { key: "downloads", labelKey: "downloadableContent" },
  { key: "merch", labelKey: "releaseMerch" },
  { key: "recommended", labelKey: "recommendedAlbums" },
  { key: "other", labelKey: "sectionOtherActions" },
] as const;

export type ReleaseSectionKey = (typeof SECTIONS)[number]["key"];

const releaseSectionId = (key: ReleaseSectionKey) => `release-${key}`;

export const ReleaseSection: React.FC<{
  section: ReleaseSectionKey;
  children: React.ReactNode;
}> = ({ section, children }) => (
  <section id={releaseSectionId(section)} className="scroll-mt-32">
    {children}
  </section>
);

const ReleaseSectionNav: React.FC = () => {
  const { t } = useTranslation("translation", { keyPrefix: "manageAlbum" });
  const { activeId } = useActiveSection(
    SECTIONS.map((section) => releaseSectionId(section.key))
  );

  return (
    <SideNav
      ariaLabel={t("sectionsNav")}
      items={SECTIONS.map((section) => ({
        key: section.key,
        label: t(section.labelKey),
        href: `#${releaseSectionId(section.key)}`,
        isActive: releaseSectionId(section.key) === activeId,
      }))}
    />
  );
};

export default ReleaseSectionNav;
