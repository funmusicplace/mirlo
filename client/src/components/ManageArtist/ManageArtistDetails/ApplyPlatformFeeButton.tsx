import { ArtistButton } from "components/Artist/ArtistButtons";
import React from "react";
import { useTranslation } from "react-i18next";
import api from "services/api";
import { useSnackbar } from "state/SnackbarContext";

const ApplyPlatformFeeButton: React.FC<{ artistId: number }> = ({
  artistId,
}) => {
  const { t } = useTranslation("translation", { keyPrefix: "artistForm" });
  const snackbar = useSnackbar();
  const [isPending, setIsPending] = React.useState(false);

  const onClick = React.useCallback(async () => {
    if (!window.confirm(t("applyPlatformFeeConfirm") ?? "")) {
      return;
    }
    try {
      setIsPending(true);
      await api.post<unknown, unknown>(
        `manage/artists/${artistId}/applyPlatformFee`,
        {}
      );
      snackbar(t("applyPlatformFeeSuccess"), { type: "success" });
    } catch (e) {
      console.error(e);
      snackbar(t("applyPlatformFeeError"), { type: "warning" });
    } finally {
      setIsPending(false);
    }
  }, [artistId, snackbar, t]);

  return (
    <ArtistButton
      type="button"
      variant="dashed"
      onClick={onClick}
      disabled={isPending}
      isLoading={isPending}
      wrap
      className="mt-2 max-w-full"
    >
      {t("applyPlatformFeeToAll")}
    </ArtistButton>
  );
};

export default ApplyPlatformFeeButton;
