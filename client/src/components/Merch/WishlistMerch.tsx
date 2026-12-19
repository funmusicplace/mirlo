import WishlistToggle from "components/common/WishlistToggle";
import React from "react";
import { useTranslation } from "react-i18next";

const WishlistMerch: React.FC<{
  merch: { id: string };
  collapse?: boolean;
}> = ({ merch, collapse }) => {
  const { t } = useTranslation("translation", { keyPrefix: "wishlist" });

  const isWishlisted = React.useCallback(
    (user: LoggedInUser) =>
      !!user.wishlist?.find((entry) => entry.merchId === merch.id),
    [merch.id]
  );

  return (
    <WishlistToggle
      endpoint={`merch/${merch.id}/wishlist`}
      bodyKey="wishlist"
      isWishlisted={isWishlisted}
      addLabel={t("wishlistThisMerch")}
      removeLabel={t("removeMerchFromWishlist")}
      collapse={collapse}
      variant={collapse ? "compact" : "artist"}
    />
  );
};

export default WishlistMerch;
