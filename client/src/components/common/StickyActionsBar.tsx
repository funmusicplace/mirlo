import { cx } from "@emotion/css";
import React from "react";
import useShow from "utils/useShow";

const StickyActionsBar: React.FC<{
  className?: string;
  title?: React.ReactNode;
  children: React.ReactNode;
}> = ({ className, title, children }) => {
  const headerShow = useShow();

  return (
    // TODO: replace the z-1001 with a shared z-index design.
    // 1001 is just one above AutoComplete (z-1000) so the tags dropdown
    // doesn't render over the sticky save bar when it opens.
    <div
      className={cx(
        "sticky z-[1001] flex border-b border-(--mi-tint-x-color) bg-(--mi-background-color) transition-[top] duration-300",
        title ? "items-center justify-between gap-4 py-2" : "py-4",
        headerShow === "down" ? "top-0" : "top-(--header-cover-sticky-height)",
        className
      )}
    >
      {title && <h1 className="m-0!">{title}</h1>}
      {children}
    </div>
  );
};

export default StickyActionsBar;
