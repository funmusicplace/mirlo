import {
  ArtistButton,
  ArtistButtonAnchor,
} from "components/Artist/ArtistButtons";
import Modal from "components/common/Modal";
import { useInstanceSettings } from "queries/instanceSettings";
import React from "react";
import { useTranslation } from "react-i18next";

const CatalogExportSupportModal: React.FC<{
  open: boolean;
  supportUrl: string;
  onClose: () => void;
}> = ({ open, supportUrl, onClose }) => {
  const { t } = useTranslation("translation", {
    keyPrefix: "catalogExport",
  });
  const { supportMessage } = useInstanceSettings();

  return (
    <Modal
      open={open}
      size="small"
      title={t("supportTitle")}
      ariaDescribedBy="description-catalog-export-support"
      onClose={onClose}
    >
      <p
        id="description-catalog-export-support"
        className="whitespace-pre-line"
      >
        {supportMessage ?? t("supportMessage")}
      </p>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <ArtistButton type="button" variant="outlined" onClick={onClose}>
          {t("supportClose")}
        </ArtistButton>
        <ArtistButtonAnchor
          href={supportUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t("supportButton")}
        </ArtistButtonAnchor>
      </div>
    </Modal>
  );
};

export default CatalogExportSupportModal;
