import LoadingBlocks from "components/Artist/LoadingBlocks";
import { SectionHeader } from "components/common/SectionHeader";
import WidthContainer from "components/common/WidthContainer";
import React from "react";

const SearchSection: React.FC<{
  heading: string;
  isLoading: boolean;
  isEmpty: boolean;
  emptyMessage: string;
  children: React.ReactNode;
}> = ({ heading, isLoading, isEmpty, emptyMessage, children }) => (
  <>
    <SectionHeader>
      <WidthContainer variant="big" justify="space-between" className="flex">
        <h2 className="h5 section-header__heading">{heading}</h2>
      </WidthContainer>
    </SectionHeader>
    <WidthContainer variant="big" justify="center">
      <div className="flex w-full flex-wrap p-(--mi-side-paddings-xsmall)">
        {isLoading && <LoadingBlocks squares />}
        {!isLoading && isEmpty && <p>{emptyMessage}</p>}
        {!isLoading && !isEmpty && children}
      </div>
    </WidthContainer>
  </>
);

export default SearchSection;
