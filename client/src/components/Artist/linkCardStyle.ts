import { css } from "@emotion/css";

import { bp } from "../../constants";

export const linkCardClass = css`
  margin: 0.5rem 0;
  width: 100%;
  overflow: hidden;
  border: 1px solid var(--mi-button-color);
  border-radius: var(--mi-border-radius-focus);
  background-color: var(--mi-button-color);
  color: var(--mi-button-text-color);
  font-size: 1.125rem;

  @media screen and (min-width: ${Number(bp.medium) + 1}px) {
    font-size: 1.25rem;
  }

  & a,
  & button {
    color: var(--mi-button-text-color) !important;
    background-color: transparent !important;
  }

  & a svg,
  & button svg {
    fill: var(--mi-button-text-color) !important;
  }

  & a:hover:not(:disabled),
  & button:hover:not(:disabled) {
    color: var(--mi-button-color) !important;
    background-color: var(--mi-button-text-color) !important;
    filter: none !important;
  }

  & a:hover:not(:disabled) svg,
  & button:hover:not(:disabled) svg {
    fill: var(--mi-button-color) !important;
  }
`;
