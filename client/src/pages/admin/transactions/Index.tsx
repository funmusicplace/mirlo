import AdminPageContainer from "components/Admin/AdminPageContainer";
import SectionNav from "components/common/SectionNav";
import React from "react";
import { useTranslation } from "react-i18next";
import { NavLink, Outlet } from "react-router-dom";

export const Index: React.FC = () => {
  const { t } = useTranslation("translation", { keyPrefix: "admin" });

  return (
    <div className="w-full flex flex-col">
      <SectionNav uppercase={false} transparent>
        <li>
          <NavLink to="purchases">{t("purchases")}</NavLink>
        </li>
        <li>
          <NavLink to="subscriptions">{t("subscriptions")}</NavLink>
        </li>
        <li>
          <NavLink to="tips">{t("tips")}</NavLink>
        </li>
        <li>
          <NavLink to="fundraiser-pledges">{t("fundraiserPledges")}</NavLink>
        </li>
      </SectionNav>
      <AdminPageContainer>
        <Outlet />
      </AdminPageContainer>
    </div>
  );
};

export default Index;
