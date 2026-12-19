import React from "react";
import { Navigate } from "react-router-dom";
import { MANAGE_TAB_PATHS, manageTabIdsForProfile } from "utils/artistTabs";
import useManagedArtistQuery from "utils/useManagedArtistQuery";

const ManageProfileLanding: React.FC = () => {
  const { data: artist } = useManagedArtistQuery();

  if (!artist) {
    return null;
  }

  const [firstTabId] = manageTabIdsForProfile(artist);

  return (
    <Navigate
      to={firstTabId ? MANAGE_TAB_PATHS[firstTabId] : "customize"}
      replace={true}
    />
  );
};

export default ManageProfileLanding;
