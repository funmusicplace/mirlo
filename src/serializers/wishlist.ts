import { addSizesToStoredImage } from "../utils/artist";
import {
  resolveReleaseArtists,
  resolveTrackArtists,
  serializeTrackGroupArtists,
} from "../utils/releaseArtists";
import { WishlistItemWithTarget } from "../utils/wishlist";

import { serializeMerch } from "./merch";
import { processSingleTrackGroup } from "./trackGroup";
import { omitPrivateProfileFields } from "./utils";

const serializeWishlistTrack = (
  track: NonNullable<WishlistItemWithTarget["track"]>
) => {
  const { profileId, profile, ...tgRest } = track.trackGroup;
  const releaseArtists = resolveReleaseArtists(
    track.trackGroup.trackGroupArtists,
    profile
  );
  return {
    ...track,
    ...resolveTrackArtists(track.trackArtists, releaseArtists.releaseArtists),
    trackGroup: {
      ...tgRest,
      trackGroupArtists: serializeTrackGroupArtists(
        track.trackGroup.trackGroupArtists
      ),
      ...releaseArtists,
      artistId: profileId,
      artist: profile ? omitPrivateProfileFields(profile) : profile,
      cover: addSizesToStoredImage(track.trackGroup.cover),
    },
  };
};

export const serializeWishlistItem = (
  item: WishlistItemWithTarget,
  options?: { loggedInUserId?: number }
) => {
  const { trackGroup, track, merch, ...rest } = item;
  return {
    ...rest,
    trackGroup: trackGroup
      ? processSingleTrackGroup(trackGroup, options)
      : null,
    track: track ? serializeWishlistTrack(track) : null,
    merch: merch ? serializeMerch(merch) : null,
  };
};
