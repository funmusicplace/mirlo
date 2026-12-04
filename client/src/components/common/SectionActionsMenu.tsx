import {
  ArtistButton,
  ArtistButtonLink,
} from "components/Artist/ArtistButtons";
import DropdownMenu from "components/common/DropdownMenu";
import {
  DropdownMenuItemButton,
  DropdownMenuItemLink,
} from "components/common/DropdownMenuItem";
import React from "react";

export type SectionAction = {
  key: string;
  label: string;
  icon: React.ReactElement;
  to?: string;
  onClick?: () => void;
  isLoading?: boolean;
};

export const SectionActionButtons: React.FC<{ actions: SectionAction[] }> = ({
  actions,
}) => (
  <>
    {actions.map((action) =>
      action.to ? (
        <ArtistButtonLink
          key={action.key}
          to={action.to}
          variant="dashed"
          size="compact"
          startIcon={action.icon}
        >
          {action.label}
        </ArtistButtonLink>
      ) : (
        <ArtistButton
          key={action.key}
          onClick={action.onClick}
          startIcon={action.icon}
          size="compact"
          variant="dashed"
          isLoading={action.isLoading}
          disabled={action.isLoading}
        >
          {action.label}
        </ArtistButton>
      )
    )}
  </>
);

const SectionActionsMenu: React.FC<{
  label: string;
  actions: SectionAction[];
}> = ({ label, actions }) => (
  <DropdownMenu
    trigger={
      <ArtistButton variant="dashed" size="compact">
        {label}
      </ArtistButton>
    }
  >
    <ul>
      {actions.map((action) => (
        <li key={action.key}>
          {action.to ? (
            <DropdownMenuItemLink to={action.to} startIcon={action.icon}>
              {action.label}
            </DropdownMenuItemLink>
          ) : (
            <DropdownMenuItemButton
              type="button"
              startIcon={action.icon}
              onClick={action.onClick}
              isLoading={action.isLoading}
              disabled={action.isLoading}
            >
              {action.label}
            </DropdownMenuItemButton>
          )}
        </li>
      ))}
    </ul>
  </DropdownMenu>
);

export default SectionActionsMenu;
