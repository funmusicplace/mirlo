import styled from "@emotion/styled";
import React from "react";
import { useMatchMedia } from "utils/useMatchMedia";
import { useScrollActiveTabIntoView } from "utils/useScrollActiveTabIntoView";
import useShow from "utils/useShow";

import { bp } from "../../constants";

export type SideNavItem = {
  key: string;
  label: React.ReactNode;
  isActive: boolean;
  href?: string;
  onClick?: () => void;
  trailing?: React.ReactNode;
};

export const SideNavLayout = styled.div<{ navWidth: string }>`
  display: grid;
  grid-template-columns: ${(props) => props.navWidth} minmax(0, 1fr);
  gap: 2.5rem;

  @media screen and (max-width: ${bp.medium}px) {
    display: flex;
    flex-direction: column;
    gap: 1.5rem;
  }
`;

const StickyHead = styled.div<{ isHeaderHidden: boolean }>`
  position: sticky;
  top: ${(props) =>
    props.isHeaderHidden ? "0" : "var(--header-cover-sticky-height)"};
  z-index: 1001;
  background: var(--mi-background-color);
  transition: top 300ms;
`;

export const SIDE_NAV_HEAD_STUCK_ATTRIBUTE = "data-side-nav-head-stuck";

export const SideNavStickyHead: React.FC<{
  className?: string;
  children: React.ReactNode;
}> = ({ className, children }) => {
  const headerShow = useShow();
  const isHeaderHidden = headerShow === "down";
  const sentinelRef = React.useRef<HTMLDivElement>(null);
  const [isStuck, setIsStuck] = React.useState(false);

  React.useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) {
      return;
    }
    let stickyTop = 0;
    if (!isHeaderHidden) {
      stickyTop = parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue(
          "--header-cover-sticky-height"
        )
      );
    }
    const observer = new IntersectionObserver(
      ([entry]) =>
        setIsStuck(
          entry.boundingClientRect.top < (entry.rootBounds?.top ?? stickyTop)
        ),
      { rootMargin: `-${stickyTop}px 0px 0px 0px` }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [isHeaderHidden]);

  return (
    <>
      <div ref={sentinelRef} />
      <StickyHead
        isHeaderHidden={isHeaderHidden}
        className={className}
        {...{ [SIDE_NAV_HEAD_STUCK_ATTRIBUTE]: isStuck || undefined }}
      >
        {children}
      </StickyHead>
    </>
  );
};

export const useIsSideNavCollapsed = () =>
  useMatchMedia(`screen and (max-width: ${bp.medium}px)`);

const Nav = styled.nav<{ topOffset: string; isHeaderHidden: boolean }>`
  position: sticky;
  top: calc(
    ${(props) =>
        props.isHeaderHidden ? "0px" : "var(--header-cover-sticky-height)"} +
      ${(props) => props.topOffset}
  );
  align-self: start;
  transition: top 300ms;

  h2 {
    margin: 0 0 0.6rem 0.625rem;
    font-size: 0.75rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    opacity: 0.6;
  }

  ol {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
  }

  ol a,
  ol button {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    width: 100%;
    padding: 0.375rem 0.625rem;
    border: 0;
    border-left: 3px solid transparent;
    border-radius: 0 var(--mi-border-radius) var(--mi-border-radius) 0;
    background: none;
    color: var(--mi-normal-foreground-color);
    font: inherit;
    text-align: left;
    text-decoration: none;
    opacity: 0.75;
    cursor: pointer;

    &:hover,
    &[aria-current] {
      opacity: 1;
      background: var(--mi-darken-background-color);
    }

    &[aria-current] {
      border-left-color: var(--mi-button-color);
      font-weight: 600;
    }
  }

  .extra {
    margin: 1.25rem 0 0 calc(0.625rem + 3px);
  }

  @media screen and (max-width: ${bp.medium}px) {
    position: static;
    align-self: stretch;

    h2,
    .extra {
      display: none;
    }

    ol {
      flex-direction: row;
      overflow-x: auto;
      scrollbar-width: none;
      border-bottom: 1px solid var(--mi-tint-x-color);
    }

    ol a,
    ol button {
      white-space: nowrap;
      border-left: 0;
      border-bottom: 3px solid transparent;
      border-radius: 0;

      &[aria-current] {
        background: none;
        border-bottom-color: var(--mi-button-color);
      }
    }
  }
`;

const PanelNav = styled.nav<{ isHeaderHidden: boolean }>`
  position: sticky;
  top: ${(props) =>
    props.isHeaderHidden ? "0" : "var(--header-cover-sticky-height)"};
  z-index: 1;
  transition: top 300ms;

  ol {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
  }

  ol a,
  ol button {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    width: 100%;
    padding: 0.75rem 1rem 0.75rem calc(1rem + 3px);
    border: 0;
    border-left: 3px solid transparent;
    border-bottom: 1px solid var(--mi-tint-x-color);
    background: none;
    color: var(--mi-normal-foreground-color);
    font: inherit;
    text-align: left;
    text-decoration: none;
    cursor: pointer;

    &:hover {
      background: var(--mi-tint-x-color);
    }

    &[aria-current] {
      position: relative;
      width: calc(100% + 1px);
      border-left-color: var(--mi-button-color);
      background: var(--mi-background-color);
      font-weight: 600;
    }
  }

  @media screen and (max-width: ${bp.medium}px) {
    background: var(--mi-background-color);

    ol {
      flex-direction: row;
      overflow-x: auto;
      scrollbar-width: none;
      padding: 0 0.375rem;
      border-bottom: 1px solid var(--mi-tint-x-color);
    }

    ol a,
    ol button {
      width: auto;
      padding: 0.75rem 0.625rem;
      white-space: nowrap;
      border-left: 0;
      border-bottom: 3px solid transparent;

      &[aria-current] {
        width: auto;
        background: none;
        border-bottom-color: var(--mi-button-color);
      }
    }
  }
`;

const SideNavItems: React.FC<{
  items: SideNavItem[];
  ariaCurrentValue: "location" | "step";
  id?: string;
}> = ({ items, ariaCurrentValue, id }) => (
  <ol id={id}>
    {items.map((item) => (
      <li key={item.key}>
        {item.href ? (
          <a
            href={item.href}
            aria-current={item.isActive ? ariaCurrentValue : undefined}
            onClick={item.onClick}
          >
            {item.label}
            {item.trailing}
          </a>
        ) : (
          <button
            type="button"
            aria-current={item.isActive ? ariaCurrentValue : undefined}
            onClick={item.onClick}
          >
            {item.label}
            {item.trailing}
          </button>
        )}
      </li>
    ))}
  </ol>
);

export const PanelSideNav: React.FC<{
  ariaLabel: string;
  items: SideNavItem[];
  ariaCurrentValue?: "location" | "step";
}> = ({ ariaLabel, items, ariaCurrentValue = "location" }) => {
  const scrollId = `panel-nav-${React.useId().replace(/:/g, "")}`;
  const headerShow = useShow();
  useScrollActiveTabIntoView(
    scrollId,
    items.find((item) => item.isActive)?.key,
    "[aria-current]"
  );

  return (
    <PanelNav aria-label={ariaLabel} isHeaderHidden={headerShow === "down"}>
      <SideNavItems
        id={scrollId}
        items={items}
        ariaCurrentValue={ariaCurrentValue}
      />
    </PanelNav>
  );
};

const SideNav: React.FC<{
  ariaLabel: string;
  items: SideNavItem[];
  ariaCurrentValue?: "location" | "step";
  heading?: string;
  topOffset?: string;
  className?: string;
  children?: React.ReactNode;
}> = ({
  ariaLabel,
  items,
  ariaCurrentValue = "location",
  heading,
  topOffset = "1rem",
  className,
  children,
}) => {
  const scrollId = `side-nav-${React.useId().replace(/:/g, "")}`;
  const headerShow = useShow();
  useScrollActiveTabIntoView(
    scrollId,
    items.find((item) => item.isActive)?.key,
    "[aria-current]"
  );

  return (
    <Nav
      aria-label={ariaLabel}
      topOffset={topOffset}
      isHeaderHidden={headerShow === "down"}
      className={className}
    >
      {heading && <h2>{heading}</h2>}
      <SideNavItems
        id={scrollId}
        items={items}
        ariaCurrentValue={ariaCurrentValue}
      />
      {children && <div className="extra">{children}</div>}
    </Nav>
  );
};

export default SideNav;
