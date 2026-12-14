import { useQuery } from "@tanstack/react-query";
import SideNav from "components/common/SideNav";
import { queryConnectedApps } from "queries/oauth";
import React from "react";
import { useTranslation } from "react-i18next";
import { useActiveSection } from "utils/useActiveSection";

const SECTIONS = [
  { id: "account-details", labelKey: "accountDetails" },
  { id: "account-notifications", labelKey: "notificationSettings" },
  { id: "account-security", labelKey: "security" },
  { id: "account-connected-apps", labelKey: "connectedApps" },
  { id: "account-delete", labelKey: "deleteAccountSection" },
] as const;

const AccountSectionNav: React.FC<{ userId: number }> = ({ userId }) => {
  const { t } = useTranslation("translation", { keyPrefix: "profile" });
  const { data: connectedApps = [] } = useQuery(queryConnectedApps(userId));
  const sections = SECTIONS.filter(
    (section) =>
      section.id !== "account-connected-apps" || connectedApps.length > 0
  );
  const { activeId } = useActiveSection(sections.map((section) => section.id));

  return (
    <SideNav
      ariaLabel={t("accountSectionsNav")}
      topOffset="5rem"
      items={sections.map((section) => ({
        key: section.id,
        label: t(section.labelKey),
        href: `#${section.id}`,
        isActive: section.id === activeId,
      }))}
    />
  );
};

export default AccountSectionNav;
