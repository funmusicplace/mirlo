import ArtistLink from "components/Artist/ArtistLink";
import ImageWithPlaceholder from "components/common/ImageWithPlaceholder";
import { PublicFundraiserListItem } from "queries/fundraisers";
import React from "react";
import { Link } from "react-router-dom";
import { getFundraiserUrl } from "utils/artist";

const FundraiserSearchCard: React.FC<{
  fundraiser: PublicFundraiserListItem;
}> = ({ fundraiser }) => {
  const url = getFundraiserUrl(fundraiser.artist, fundraiser);

  return (
    <li className="mb-2 max-md:mb-4">
      <Link to={url}>
        <ImageWithPlaceholder
          src={fundraiser.images?.[0]?.sizes?.[600]}
          alt={fundraiser.name}
          size={400}
          square
          objectFit="cover"
          className="[&_img]:w-full!"
        />
      </Link>
      <div className="flex flex-col pt-2 text-(--mi-font-size-small)">
        <h3 className="m-0! p-0! font-normal [font-size:inherit]!">
          <Link to={url} className="no-underline! hover:underline!">
            {fundraiser.name}
          </Link>
        </h3>
        <ArtistLink
          artist={fundraiser.artist}
          className="no-underline! hover:underline! text-(--mi-font-size-xsmall)"
        />
      </div>
    </li>
  );
};

export default FundraiserSearchCard;
