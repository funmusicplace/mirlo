import { useQuery } from "@tanstack/react-query";
import { queryListenerProfile, queryManagedArtists } from "queries";
import { useInstanceSettings } from "queries/instanceSettings";
import React from "react";
import { useMatch } from "react-router-dom";
import { useAuthContext } from "state/AuthContext";

const CanCreateArtists: React.FC<{
  children: React.ReactNode;
  allowListenerProfile?: boolean;
}> = ({ children, allowListenerProfile }) => {
  const { isClosedToPublicArtistSignup } = useInstanceSettings();

  const { user } = useAuthContext();

  const { data: { results: artists } = {}, isFetched } = useQuery(
    queryManagedArtists()
  );
  const { data: listenerProfile } = useQuery(queryListenerProfile());
  const managedProfileMatch = useMatch("/manage/artists/:artistId/*");
  const isOwnListenerProfilePage =
    !!allowListenerProfile &&
    !!listenerProfile &&
    managedProfileMatch?.params.artistId === String(listenerProfile.id);
  const canSeeManageArtists = isClosedToPublicArtistSignup
    ? user?.canCreateArtists || !!artists?.length || isOwnListenerProfilePage
    : true;

  if (!isFetched) {
    return null;
  }

  if (!canSeeManageArtists) {
    return null;
  }

  return <>{children}</>;
};

export default CanCreateArtists;
