import ArtistSquare from "components/Artist/ArtistSquare";
import Pill from "components/common/Pill";
import TrackgroupGrid from "components/common/TrackgroupGrid";

import FollowedArtistRow from "./FollowedArtistRow";

type Tier = ArtistUserSubscription["artistSubscriptionTier"];

const FollowedArtistTile: React.FC<{ tier: Tier }> = ({ tier }) => (
  <div className="relative">
    <ArtistSquare artist={tier.artist} />
    {!tier.isDefaultTier && (
      <Pill
        className="absolute top-2 right-2 max-w-[60%] bg-(--mi-off-white)!"
        title={tier.name}
      >
        <span className="truncate">{tier.name}</span>
      </Pill>
    )}
  </div>
);

const FollowedArtists: React.FC<{
  subscriptions: ArtistUserSubscription[];
  asList: boolean;
}> = ({ subscriptions, asList }) => {
  const tiers = subscriptions.map((s) => s.artistSubscriptionTier);

  if (asList) {
    return (
      <ul className="m-0 list-none p-0">
        {tiers.map((tier) => (
          <FollowedArtistRow key={tier.artist.id} tier={tier} />
        ))}
      </ul>
    );
  }

  return (
    <TrackgroupGrid gridNumber="6">
      {tiers.map((tier) => (
        <FollowedArtistTile key={tier.artist.id} tier={tier} />
      ))}
    </TrackgroupGrid>
  );
};

export default FollowedArtists;
