import { css } from "@emotion/css";
import WidthContainer from "components/common/WidthContainer";
import React from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";

import LogInForm from "components/common/LogInForm";
import { safeRedirect } from "utils/safeRedirect";

function Index() {
  const { t } = useTranslation("translation", { keyPrefix: "logIn" });
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const afterLogIn = React.useCallback(() => {
    navigate(safeRedirect(searchParams.get("redirect")) ?? "/");
  }, [navigate, searchParams]);

  return (
    <WidthContainer variant="small">
      <div
        className={css`
          padding-top: 10vh;
          margin: 0 auto;
        `}
      >
        <h1>{t("logIn")}</h1>
        <LogInForm afterLogIn={afterLogIn} />
      </div>

      <br />

      <img
        alt=""
        src="/static/images/blackbird.png"
        className={css`
          width: 100%;
          padding: 4rem 0;
        `}
      />
    </WidthContainer>
  );
}

export default Index;
