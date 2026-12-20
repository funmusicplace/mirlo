const ProfileAvatar: React.FC<{
  profile: Pick<Artist, "avatar">;
  className?: string;
}> = ({ profile, className = "" }) => {
  const src = profile.avatar?.sizes?.[60];

  if (!src) {
    return null;
  }

  return (
    <img
      src={src}
      alt=""
      className={`shrink-0 rounded-full object-cover ${className}`}
    />
  );
};

export default ProfileAvatar;
