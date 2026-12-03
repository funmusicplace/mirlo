import React from "react";

const PLAYER_HEIGHT_VARIABLE = "--player-height";

const usePlayerHeightVariable = () => {
  const observer = React.useRef<ResizeObserver | null>(null);

  return React.useCallback((element: HTMLElement | null) => {
    const rootStyle = document.documentElement.style;
    observer.current?.disconnect();
    observer.current = null;

    if (!element) {
      rootStyle.removeProperty(PLAYER_HEIGHT_VARIABLE);
      return;
    }

    observer.current = new ResizeObserver(() => {
      rootStyle.setProperty(
        PLAYER_HEIGHT_VARIABLE,
        `${element.getBoundingClientRect().height}px`
      );
    });
    observer.current.observe(element);
  }, []);
};

export default usePlayerHeightVariable;
