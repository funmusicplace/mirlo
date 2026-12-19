import React from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useAuthContext } from "state/AuthContext";
import { canUserEditArtist, getArtistManageUrl } from "utils/artist";
import { profileHasCapability } from "utils/profileCapabilities";

const ProfileFirstPostPrompt: React.FC<{ artist: Artist }> = ({ artist }) => {
  const { t } = useTranslation("translation", { keyPrefix: "artist" });
  const { user } = useAuthContext();

  if (
    !canUserEditArtist(user, artist, { allowAdmin: false }) ||
    !profileHasCapability(artist, "posts") ||
    profileHasCapability(artist, "releases")
  ) {
    return null;
  }

  return (
    <p className="text-center">
      <Trans
        t={t}
        i18nKey="firstPostPrompt"
        components={{
          link: <Link to={`${getArtistManageUrl(artist.id)}/posts`} />,
        }}
      />
    </p>
  );
};

export default ProfileFirstPostPrompt;
