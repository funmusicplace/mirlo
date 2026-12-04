import { cx } from "@emotion/css";
import WidthContainer from "components/common/WidthContainer";
import React from "react";

const AdminPageContainer: React.FC<{
  children: React.ReactNode;
  variant?: "big" | "medium";
  noTopPadding?: boolean;
}> = ({ children, variant = "big", noTopPadding = false }) => (
  <WidthContainer
    variant={variant}
    justify="center"
    className={cx("grow px-3 pb-12", !noTopPadding && "pt-6")}
  >
    {children}
  </WidthContainer>
);

export default AdminPageContainer;
