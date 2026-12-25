import LoadingBlocks from "components/Artist/LoadingBlocks";
import { ButtonLink } from "components/common/Button";
import { SectionHeader } from "components/common/SectionHeader";
import SpaceBetweenDiv from "components/common/SpaceBetweenDiv";
import WidthContainer from "components/common/WidthContainer";
import React from "react";
import { FaChevronRight } from "react-icons/fa";

const SearchSection: React.FC<{
  heading: string;
  isLoading: boolean;
  isEmpty: boolean;
  emptyMessage: string;
  emptyAction?: { to: string; label: string };
  children: React.ReactNode;
}> = ({ heading, isLoading, isEmpty, emptyMessage, emptyAction, children }) => (
  <>
    <SectionHeader>
      <WidthContainer variant="big" justify="space-between" className="flex">
        <h2 className="h5 section-header__heading">{heading}</h2>
      </WidthContainer>
    </SectionHeader>
    <WidthContainer variant="big" justify="center">
      <div className="flex w-full flex-wrap p-(--mi-side-paddings-xsmall)">
        {isLoading && <LoadingBlocks squares />}
        {!isLoading && isEmpty && (
          <SpaceBetweenDiv>
            <p>{emptyMessage}</p>
            {emptyAction && (
              <ButtonLink
                to={emptyAction.to}
                variant="outlined"
                endIcon={<FaChevronRight />}
              >
                {emptyAction.label}
              </ButtonLink>
            )}
          </SpaceBetweenDiv>
        )}
        {!isLoading && !isEmpty && children}
      </div>
    </WidthContainer>
  </>
);

export default SearchSection;
