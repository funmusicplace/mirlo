import React from "react";
import { Navigate } from "react-router-dom";
import { getArtistUrl } from "utils/artist";
import { profileLacksAllCapabilities } from "utils/profileCapabilities";
import useArtistQuery from "utils/useArtistQuery";
import useManagedArtistQuery from "utils/useManagedArtistQuery";

const RequirePublicProfileCapability: React.FC<{
  anyOf: readonly ProfileCapability[];
  children: React.ReactNode;
}> = ({ anyOf, children }) => {
  const { data: artist } = useArtistQuery();

  if (artist && profileLacksAllCapabilities(artist, anyOf)) {
    return <Navigate to={getArtistUrl(artist)} replace={true} />;
  }
  return <>{children}</>;
};

const RequireManagedProfileCapability: React.FC<{
  anyOf: readonly ProfileCapability[];
  children: React.ReactNode;
}> = ({ anyOf, children }) => {
  const { data: artist } = useManagedArtistQuery();

  if (artist && profileLacksAllCapabilities(artist, anyOf)) {
    return <Navigate to={`/manage/artists/${artist.id}`} replace={true} />;
  }
  return <>{children}</>;
};

export const withProfileCapability =
  (
    scope: "public" | "manage",
    anyOf: readonly ProfileCapability[],
    Component: React.ComponentType
  ) =>
  () => {
    const Guard =
      scope === "public"
        ? RequirePublicProfileCapability
        : RequireManagedProfileCapability;
    return (
      <Guard anyOf={anyOf}>
        <Component />
      </Guard>
    );
  };
