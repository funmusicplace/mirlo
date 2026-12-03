import React from "react";
import { useLocation } from "react-router-dom";

export function useScrollActiveTabIntoView(
  scrollId: string,
  activeKey?: string,
  activeSelector = "a.active"
) {
  const { pathname } = useLocation();
  const isFirstRun = React.useRef(true);

  React.useEffect(() => {
    const container = document.getElementById(scrollId);
    if (!container) return;
    const active = container.querySelector<HTMLElement>(activeSelector);
    if (!active) return;
    const containerRect = container.getBoundingClientRect();
    const activeRect = active.getBoundingClientRect();
    const offset =
      (activeRect.left + activeRect.right) / 2 -
      (containerRect.left + containerRect.right) / 2;
    container.scrollTo({
      left: container.scrollLeft + offset,
      behavior: isFirstRun.current ? "auto" : "smooth",
    });
    isFirstRun.current = false;
  }, [scrollId, pathname, activeKey, activeSelector]);
}
