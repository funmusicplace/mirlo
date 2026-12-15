import FollowEmailToggle from "components/common/FollowEmailToggle";
import Pill from "components/common/Pill";
import { Link } from "react-router-dom";
import { getArtistUrl } from "utils/artist";

const FollowedArtistRow: React.FC<{
  tier: ArtistUserSubscription["artistSubscriptionTier"];
}> = ({ tier }) => {
  const { artist } = tier;
  const avatar = artist.avatar?.sizes?.[60] ?? artist.background?.sizes?.[625];

  return (
    <li className="flex flex-wrap items-center gap-4 border-b border-(--mi-tint-x-color) py-3">
      <Link
        to={getArtistUrl(artist)}
        className="flex min-w-0 flex-1 items-center gap-3 no-underline! hover:underline!"
      >
        {avatar ? (
          <img
            src={avatar}
            alt=""
            width={40}
            height={40}
            className="h-10 w-10 shrink-0 rounded-full object-cover"
          />
        ) : (
          <span className="h-10 w-10 shrink-0 rounded-full bg-(--mi-tint-x-color)" />
        )}
        <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <span className="truncate">{artist.name}</span>
          {!tier.isDefaultTier && (
            <Pill className="max-w-full" title={tier.name}>
              <span className="truncate">{tier.name}</span>
            </Pill>
          )}
        </span>
      </Link>
      <FollowEmailToggle artist={artist} />
    </li>
  );
};

export default FollowedArtistRow;
