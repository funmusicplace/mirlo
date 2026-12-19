import WishlistToggle from "components/common/WishlistToggle";
import React from "react";
import { useTranslation } from "react-i18next";

const Wishlist: React.FC<{
  trackGroup: { id: number };
  inArtistPage?: boolean;
  fixed?: boolean;
}> = ({ trackGroup, inArtistPage, fixed }) => {
  const { t } = useTranslation("translation", { keyPrefix: "wishlist" });

  const isWishlisted = React.useCallback(
    (loggedInUser: LoggedInUser) =>
      !!loggedInUser.wishlist?.find((w) => w.trackGroupId === trackGroup.id),
    [trackGroup.id]
  );

  let variant: "fixed" | "artist" | "icon" = "icon";
  if (fixed) {
    variant = "fixed";
  } else if (inArtistPage) {
    variant = "artist";
  }

  return (
    <WishlistToggle
      endpoint={`trackGroups/${trackGroup.id}/wishlist`}
      bodyKey="wishlist"
      isWishlisted={isWishlisted}
      addLabel={t("addToWishlist")}
      removeLabel={t("removeFromWishlist")}
      variant={variant}
    />
  );
};

export default Wishlist;
