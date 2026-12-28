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
          <NavLink to="track-groups">{t("trackgroups")}</NavLink>
        </li>
        <li>
          <NavLink to="artists">{t("artists")}</NavLink>
        </li>
        <li>
          <NavLink to="users">{t("users")}</NavLink>
        </li>
        <li>
          <NavLink to="invites">{t("invites")}</NavLink>
        </li>
        <li>
          <NavLink to="tracks">{t("tracks")}</NavLink>
        </li>
        <li>
          <NavLink to="merch">{t("merch")}</NavLink>
        </li>
        <li>
          <NavLink to="fundraisers">{t("fundraisers")}</NavLink>
        </li>
      </SectionNav>
      <AdminPageContainer>
        <Outlet />
      </AdminPageContainer>
    </div>
  );
};

export default Index;
