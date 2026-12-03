import { cx } from "@emotion/css";
import React from "react";
import useShow from "utils/useShow";

const StickyActionsBar: React.FC<{
  className?: string;
  children: React.ReactNode;
}> = ({ className, children }) => {
  const headerShow = useShow();

  return (
    // TODO: replace the z-1001 with a shared z-index design.
    // 1001 is just one above AutoComplete (z-1000) so the tags dropdown
    // doesn't render over the sticky save bar when it opens.
    <div
      className={cx(
        "sticky z-[1001] flex border-b border-(--mi-tint-x-color) bg-(--mi-background-color) py-4 transition-[top] duration-300",
        headerShow === "down" ? "top-0" : "top-(--header-cover-sticky-height)",
        className
      )}
    >
      {children}
    </div>
  );
};

export default StickyActionsBar;
