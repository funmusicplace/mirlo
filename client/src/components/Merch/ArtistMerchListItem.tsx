import { cx } from "@emotion/css";
import ArtistItemLink from "components/Artist/ArtistItemLink";
import ArtistLink from "components/Artist/ArtistLink";
import ImageWithPlaceholder from "components/common/ImageWithPlaceholder";
import React from "react";
import { Link } from "react-router-dom";
import { getMerchUrl } from "utils/artist";

import WishlistMerch from "./WishlistMerch";

const ArtistMerchListItem: React.FC<{
  merch: Merch & { artist?: Artist };
  as?: React.ElementType<any, keyof React.JSX.IntrinsicElements>;
  headingLevel?: "h2" | "h3";
  showWishlist?: boolean;
}> = ({ merch, as, headingLevel, showWishlist }) => {
  const merchImageUrl = merch.images?.[0]?.sizes?.[600];
  const Root = as ?? "div";
  const Heading = headingLevel;
  const titleLink = (
    <ArtistItemLink
      item={merch}
      className="no-underline! hover:underline! font-normal mb-[0.2rem]"
    />
  );

  return (
    <Root
      className={cx(
        "mb-2",
        "max-md:p-0 max-md:mb-4 max-md:mt-0",
        "max-sm:text-(--mi-font-size-small)"
      )}
    >
      <div>
        <Link to={getMerchUrl(merch.artist, merch)}>
          <ImageWithPlaceholder
            src={merchImageUrl}
            alt={merch.title}
            size={400}
            square
            objectFit="contain"
            className="[&_img]:w-full!"
          />
        </Link>
        <div
          className={cx(
            "flex justify-between flex-nowrap items-start w-full min-h-10 pt-2 mb-2 max-md:mb-0",
            "text-[calc(var(--mi-font-size-small)*var(--page-scale,1))]"
          )}
        >
          <div className="flex flex-col w-full">
            {Heading ? (
              <Heading className="m-0! p-0! font-normal leading-[1.375]! [font-size:inherit]!">
                {titleLink}
              </Heading>
            ) : (
              titleLink
            )}
            <ArtistLink
              artist={merch.artist}
              className="no-underline! hover:underline! text-[calc(var(--mi-font-size-xsmall)*var(--page-scale,1))] break-words"
            />
          </div>
          {showWishlist && <WishlistMerch merch={merch} collapse />}
        </div>
      </div>
    </Root>
  );
};

export default ArtistMerchListItem;
