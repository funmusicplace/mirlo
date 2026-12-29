import { useQuery } from "@tanstack/react-query";
import Button from "components/common/Button";
import Modal from "components/common/Modal";
import TextArea from "components/common/TextArea";
import {
  queryAdminSettings,
  useUpdateAdminArtistMutation,
} from "queries/admin";
import React from "react";
import { useTranslation } from "react-i18next";
import { useSnackbar } from "state/SnackbarContext";

const DisableArtistModal: React.FC<{
  artistId: number;
  artistName?: string;
  open: boolean;
  onClose: () => void;
}> = ({ artistId, artistName, open, onClose }) => {
  const { t } = useTranslation("translation", { keyPrefix: "admin" });
  const snackbar = useSnackbar();
  const { data: settings } = useQuery(queryAdminSettings());
  const policyNotifications = settings?.settings?.policyNotifications ?? [];
  const [disableReason, setDisableReason] = React.useState("");
  const { mutateAsync: updateArtist, isPending } =
    useUpdateAdminArtistMutation();

  React.useEffect(() => {
    if (open) {
      setDisableReason("");
    }
  }, [open]);

  const handleSubmitDisable = React.useCallback(async () => {
    if (!disableReason.trim()) {
      snackbar(t("disableReasonRequired"), { type: "warning" });
      return;
    }

    try {
      await updateArtist({
        artistId,
        enabled: false,
        disableReason: disableReason.trim(),
      });
      onClose();
      snackbar(t("artistDisableSuccess", { name: artistName }), {
        type: "success",
      });
    } catch (error) {
      snackbar(t("failedToDisableArtist"), { type: "warning" });
    }
  }, [artistId, artistName, disableReason, onClose, snackbar, t, updateArtist]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("disableArtistModal")}
      size="small"
    >
      <div className="flex flex-col gap-4">
        <p>{t("disableArtistDescription")}</p>

        <TextArea
          value={disableReason}
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
            setDisableReason(e.target.value)
          }
          placeholder={t("disableReasonPlaceholder")}
          rows={6}
        />

        {policyNotifications.length > 0 && (
          <div className="flex flex-col gap-2">
            {policyNotifications.map((notification, index) => (
              <Button
                key={index}
                onClick={() => setDisableReason(notification.text)}
                type="button"
              >
                {t("prefillPolicyNotification", { name: notification.name })}
              </Button>
            ))}
          </div>
        )}

        <div className="flex gap-2 justify-end">
          <Button onClick={onClose} type="button" disabled={isPending}>
            {t("cancelButton")}
          </Button>
          <Button
            onClick={handleSubmitDisable}
            type="button"
            disabled={isPending || !disableReason.trim()}
          >
            {isPending ? t("disablingArtist") : t("disableArtistButton")}
          </Button>
        </div>
      </div>
    </Modal>
  );
};

export default DisableArtistModal;
