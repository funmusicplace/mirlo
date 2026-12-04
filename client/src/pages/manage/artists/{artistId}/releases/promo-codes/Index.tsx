import { css } from "@emotion/css";
import { ManageSectionWrapper } from "components/ManageArtist/ManageSectionWrapper";
import ShowAlbumCodes from "components/ManageArtist/PromoCodes/ShowAlbumCodes";
import React from "react";
import { useArtistContext } from "state/ArtistContext";

const Index: React.FC = () => {
  const {
    state: { artist },
  } = useArtistContext();

  if (!artist) {
    return null;
  }

  return (
    <ManageSectionWrapper
      className={css`
        margin-top: 2rem;
      `}
    >
      <ShowAlbumCodes />
    </ManageSectionWrapper>
  );
};

export default Index;
