import { css } from "@emotion/css";
import styled from "@emotion/styled";
import { useQuery } from "@tanstack/react-query";
import Button from "components/common/Button";
import Modal from "components/common/Modal";
import { Select } from "components/common/Select";
import Table from "components/common/Table";
import TextArea from "components/common/TextArea";
import { Toggle } from "components/common/Toggle";
import { uniqBy } from "lodash";
import {
  queryManagedArtist,
  queryManagedArtistSubscriptionTiers,
} from "queries";
import React from "react";
import { useTranslation } from "react-i18next";
import { FaUpload } from "react-icons/fa";
import { useCSVReader } from "react-papaparse";
import api from "services/api";
import { useArtistContext } from "state/ArtistContext";
import { useSnackbar } from "state/SnackbarContext";

const CSVReaderWrapper = styled.div`
  display: flex;
  flexdirection: row;
  margin-bottom: 10;
`;

const AcceptedFiles = styled.div`
  border: 1px solid #ccc;
  height: 45;
  line-height: 2.5;
  padding-left: 10;
  width: 50%;
  max-width: 50%;
  overflow: hidden;
`;

const RemoveButton = styled(Button)`
  border-radius: 0;
  padding: 0 20px;
`;

const ArtistSubscriberUploadData: React.FC<{
  onDone: () => void;
  setIsMenuOpen?: (bool: boolean) => void;
}> = ({ onDone, setIsMenuOpen }) => {
  const [isOpen, setIsOpen] = React.useState(false);

  const { t } = useTranslation("translation", {
    keyPrefix: "manageSubscriptions",
  });
  const [uploadedUsers, setUploadedUsers] = React.useState<
    { email: string; name?: string }[]
  >([]);

  const snackbar = useSnackbar();
  const { CSVReader } = useCSVReader();

  const [isLoadingSubscriberData, setIsLoadingSubscriberData] =
    React.useState(false);
  const {
    state: { artist },
  } = useArtistContext();
  const artistId = artist?.id;
  const artistUserId = artist?.userId;
  const [emailText, setEmailText] = React.useState<string>();
  const [confirmedNoSpam, setConfirmedNoSpam] = React.useState(false);
  const { data: managedArtist } = useQuery(
    queryManagedArtist(Number(artistId))
  );
  const canImport = !!managedArtist?.canImportSubscribers;

  const { data: tiersData } = useQuery(
    queryManagedArtistSubscriptionTiers({ artistId, includeDefault: true })
  );
  const tiers = tiersData?.results;
  const [selectedTierId, setSelectedTierId] = React.useState<string>("");

  // Default the tier selection to the artist's default (follow) tier.
  React.useEffect(() => {
    if (tiers && tiers.length > 0 && !selectedTierId) {
      const defaultTier = tiers.find((tier) => tier.isDefaultTier) ?? tiers[0];
      setSelectedTierId(String(defaultTier.id));
    }
  }, [tiers, selectedTierId]);

  const processData = (results: { data: string[][] }) => {
    try {
      const data = results.data;
      const headers = data.splice(0, 1)[0];

      const firstLineHasEmail = headers.findIndex((text) => text.includes("@"));
      const newData = data.map((line) => {
        if (firstLineHasEmail !== -1) {
          return { email: line[firstLineHasEmail] };
        }
        return headers.reduce(
          (aggr, header, idx) => {
            if (
              (header.toLowerCase() === "email" ||
                header.toLowerCase() === "e-mail" ||
                header.toLowerCase() === "subscriber") &&
              line[idx]?.includes("@")
            ) {
              aggr["email"] = line[idx];
            }

            return aggr;
          },
          {} as { email: string; name: string }
        );
      });

      setUploadedUsers(
        uniqBy(
          newData.filter((data) => !!data.email),
          "email"
        )
      );
    } catch {
      snackbar(t("somethingWentWrongUploadingEmails"), { type: "warning" });
    }
  };

  const uploadSubscriberData = React.useCallback(
    async (users: { email: string; name?: string }[]) => {
      setIsLoadingSubscriberData(true);

      try {
        if (artistUserId && artistId) {
          await api.post(`manage/artists/${artistId}/subscribers`, {
            subscribers: users,
            artistSubscriptionTierId: selectedTierId
              ? Number(selectedTierId)
              : undefined,
            confirmedNoSpam,
          });
        }
        snackbar(t("uploadedNewEmails"), { type: "success" });
        setIsOpen(false);
        onDone();
        setIsMenuOpen?.(false);
      } catch (e) {
        snackbar(t("somethingWentWrongUploadingEmails"), {
          type: "warning",
        });
      } finally {
        setIsLoadingSubscriberData(false);
      }
    },
    [
      artistUserId,
      artistId,
      selectedTierId,
      confirmedNoSpam,
      snackbar,
      onDone,
      setIsMenuOpen,
      t,
    ]
  );

  const processTextArea = React.useCallback(() => {
    const emailsAsList =
      emailText
        ?.split(/,|\r?\n/)
        .map((email) => email.replaceAll(" ", ""))
        .filter((email) => !!email) ?? [];
    const users = emailsAsList?.map((email) => ({ email }));
    setUploadedUsers(users);
    uploadSubscriberData(users);
  }, [emailText, uploadSubscriberData]);

  if (!artist) {
    return null;
  }

  return (
    <>
      <Modal
        title={t("uploadSubscribers")}
        open={isOpen}
        onClose={() => setIsOpen(false)}
      >
        {!canImport ? (
          <p>{t("importNeedsVerifiedPayments")}</p>
        ) : (
          <>
            <div className="mb-4">
              <Toggle
                id="confirm-no-spam"
                label={t("confirmNoSpam")}
                toggled={confirmedNoSpam}
                onClick={setConfirmedNoSpam}
              />
            </div>
            {uploadedUsers.length > 0 && (
              <div
                className={css`
                  p {
                    margin-top: 1rem;
                  }
                  button {
                    margin-top: 1rem;
                    margin-bottom: 1rem;
                  }
                `}
              >
                <Table>
                  <thead>
                    <tr>
                      <th>{t("email")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {uploadedUsers.map((user) => (
                      <tr key={user.email}>
                        <td>{user.email}</td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
                <Button
                  disabled={!confirmedNoSpam}
                  onClick={() => uploadSubscriberData(uploadedUsers)}
                >
                  {t("looksGood")}
                </Button>
              </div>
            )}
            {tiers && tiers.length > 0 && (
              <div
                className={css`
                  margin-bottom: 1rem;
                  label {
                    display: block;
                    margin-bottom: 0.5rem;
                  }
                `}
              >
                <label>{t("addToTier")}</label>
                <Select
                  value={selectedTierId}
                  onChange={(e) => setSelectedTierId(e.target.value)}
                  options={tiers.map((tier) => ({
                    label: tier.isDefaultTier
                      ? t("tierFollowLabel", { name: tier.name })
                      : tier.name,
                    value: String(tier.id),
                  }))}
                />
              </div>
            )}
            <h3
              className={css`
                width: 100%;
                font-weight: normal;
              `}
            >
              {t("waysToAddEmails")}
            </h3>

            <div>
              <p
                className={css`
                  margin-top: 1rem;
                  margin-bottom: 0.5rem;
                `}
              >
                {t("fileUploadDescription")}
              </p>
              <CSVReader
                onUploadAccepted={processData}
                config={{ skipEmptyLines: "greedy" }}
              >
                {({
                  getRootProps,
                  acceptedFile,
                  ProgressBar,
                  getRemoveFileProps,
                }: any) => (
                  <>
                    <CSVReaderWrapper>
                      <Button
                        className="text-sm!"
                        type="button"
                        {...getRootProps()}
                      >
                        {t("uploadACSV")}
                      </Button>
                      <AcceptedFiles>
                        {acceptedFile && acceptedFile.name}
                      </AcceptedFiles>
                      <RemoveButton {...getRemoveFileProps()}>
                        {t("remove")}
                      </RemoveButton>
                    </CSVReaderWrapper>
                    <ProgressBar style={{ background: "red" }} />
                  </>
                )}
              </CSVReader>
            </div>
            <hr
              className={css`
                margin-bottom: 1rem;
                margin-top: 1rem;
              `}
            />
            <div>
              <p>{t("pasteEmailsHere")}</p>
              <TextArea
                placeholder="email1@example.com, email2@example.com"
                onChange={(e) => setEmailText(e.target.value)}
                value={emailText}
              />
              <Button
                disabled={!confirmedNoSpam}
                onClick={() => processTextArea()}
              >
                {t("next")}
              </Button>
            </div>
          </>
        )}
      </Modal>
      <li>
        <Button
          onClick={() => setIsOpen(true)}
          size="compact"
          startIcon={<FaUpload />}
          isLoading={isLoadingSubscriberData}
        >
          {t("uploadSubscriberData", { artistName: artist.name })}
        </Button>
      </li>
    </>
  );
};

export default ArtistSubscriberUploadData;
