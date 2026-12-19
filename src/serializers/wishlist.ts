import { WishlistItemWithTarget } from "../utils/wishlist";

import { serializeMerch } from "./merch";
import { processSingleTrack } from "./track";
import { processSingleTrackGroup } from "./trackGroup";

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
    track: track ? processSingleTrack(track, options) : null,
    merch: merch ? serializeMerch(merch) : null,
  };
};
