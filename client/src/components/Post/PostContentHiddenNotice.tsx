import React from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

const ProfileName: React.FC<{ name: string }> = ({ name }) => <bdi>{name}</bdi>;

const PostContentHiddenNotice: React.FC<{ post: Post }> = ({ post }) => {
  const { t } = useTranslation("translation", { keyPrefix: "post" });

  if (post.artist?.type === "LISTENER") {
    return (
      <Trans
        t={t}
        i18nKey="notAvailableFollowersOnly"
        components={{
          follow: <Link to={`/${post.artist.urlSlug}/connect`}></Link>,
          name: <ProfileName name={post.artist.name} />,
        }}
      />
    );
  }

  return (
    <Trans
      t={t}
      i18nKey="notAvailable"
      components={{
        support: <Link to={`/${post.artist?.urlSlug}/support`}></Link>,
      }}
    />
  );
};

export default PostContentHiddenNotice;
