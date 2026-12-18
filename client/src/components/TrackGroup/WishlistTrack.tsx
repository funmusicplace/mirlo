import WishlistToggle from "components/common/WishlistToggle";
import React from "react";
import { useTranslation } from "react-i18next";

const WishlistTrack: React.FC<{
  track: { id: number };
  collapse?: boolean;
  inArtistPage?: boolean;
}> = ({ track, collapse, inArtistPage }) => {
  const { t } = useTranslation("translation", { keyPrefix: "wishlist" });

  const isWishlisted = React.useCallback(
    (user: LoggedInUser) =>
      !!user.wishlist?.find((entry) => entry.trackId === track.id),
    [track.id]
  );

  return (
    <WishlistToggle
      endpoint={`tracks/${track.id}/favorite`}
      bodyKey="favorite"
      isWishlisted={isWishlisted}
      addLabel={t(inArtistPage ? "wishlistThisTrack" : "addToWishlist")}
      removeLabel={t(
        inArtistPage ? "removeTrackFromWishlist" : "removeFromWishlist"
      )}
      collapse={collapse}
      variant={inArtistPage ? "artist" : "compact"}
    />
  );
};

export default WishlistTrack;
