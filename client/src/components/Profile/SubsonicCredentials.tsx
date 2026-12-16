import { useQuery } from "@tanstack/react-query";
import Button from "components/common/Button";
import CopyButton from "components/common/CopyButton";
import Modal from "components/common/Modal";
import SettingsSection from "components/common/SettingsSection";
import ListenerSlugForm from "components/ProfileSetup/ListenerSlugForm";
import { queryListenerProfile } from "queries";
import { useInstanceSettings } from "queries/instanceSettings";
import {
  querySubsonicCredential,
  useCreateSubsonicCredentialMutation,
  useDeleteSubsonicCredentialMutation,
} from "queries/subsonic";
import React from "react";
import { useTranslation } from "react-i18next";
import useErrorHandler from "services/useErrorHandler";
import { useAuthContext } from "state/AuthContext";
import { useConfirm } from "utils/useConfirm";

const CredentialRow: React.FC<{
  label: string;
  copyLabel: string;
  successMessage: string;
  value: string;
}> = ({ label, copyLabel, successMessage, value }) => (
  <div>
    <dt className="text-sm text-(--mi-light-foreground-color)">{label}</dt>
    <dd className="flex items-center gap-2">
      <code className="break-all">{value}</code>
      <CopyButton
        text={value}
        title={copyLabel}
        aria-label={copyLabel}
        successMessage={successMessage}
      />
    </dd>
  </div>
);

const SubsonicCredentials: React.FC<{ userId: number; userName?: string }> = ({
  userId,
  userName,
}) => {
  const { t } = useTranslation("translation", { keyPrefix: "profile" });
  const errorHandler = useErrorHandler();
  const { ask } = useConfirm();
  const [isPickingSlug, setIsPickingSlug] = React.useState(false);
  const { data: credential } = useQuery(querySubsonicCredential(userId));
  const { data: listenerProfile } = useQuery(queryListenerProfile());
  const { mutate: generate, isPending: isGenerating } =
    useCreateSubsonicCredentialMutation(userId);
  const { mutate: revoke, isPending: isRevoking } =
    useDeleteSubsonicCredentialMutation(userId);
  const isPending = isGenerating || isRevoking;
  const options = { onError: (e: unknown) => errorHandler(e) };

  // Replacing existing credentials is what locks the apps out
  const onGenerate = async () => {
    if (credential && !(await ask(t("subsonicRegenerateConfirm")))) {
      return;
    }
    if (!listenerProfile) {
      setIsPickingSlug(true);
      return;
    }
    generate(undefined, options);
  };

  const onListenerProfileCreated = () => {
    setIsPickingSlug(false);
    generate(undefined, options);
  };

  const onRevoke = async () => {
    if (await ask(t("subsonicRevokeConfirm"))) {
      revoke(undefined, options);
    }
  };

  if (credential === undefined || listenerProfile === undefined) {
    return null;
  }

  return (
    <SettingsSection id="account-subsonic" title={t("subsonicApps")}>
      <p>{t("subsonicAppsDescription")}</p>
      {credential && (
        <dl className="flex flex-col gap-3 mt-4">
          <CredentialRow
            label={t("subsonicServerUrl")}
            copyLabel={t("subsonicCopyServerUrl")}
            successMessage={t("subsonicCopied")}
            value={credential.serverUrl}
          />
          <CredentialRow
            label={t("subsonicUsername")}
            copyLabel={t("subsonicCopyUsername")}
            successMessage={t("subsonicCopied")}
            value={credential.username}
          />
          <CredentialRow
            label={t("subsonicPassword")}
            copyLabel={t("subsonicCopyPassword")}
            successMessage={t("subsonicCopied")}
            value={credential.password}
          />
        </dl>
      )}
      <div className="flex flex-wrap gap-2 mt-4">
        <Button
          variant="outlined"
          onClick={onGenerate}
          isLoading={isGenerating}
          disabled={isPending}
        >
          {credential ? t("subsonicRegenerate") : t("subsonicGenerate")}
        </Button>
        {credential && (
          <Button
            variant="outlined"
            buttonRole="warning"
            onClick={onRevoke}
            isLoading={isRevoking}
            disabled={isPending}
          >
            {t("subsonicRevoke")}
          </Button>
        )}
      </div>
      <Modal
        open={isPickingSlug}
        onClose={() => setIsPickingSlug(false)}
        title={t("subsonicPickSlugTitle")}
        size="small"
      >
        <ListenerSlugForm
          id="subsonic-listener-slug"
          label={t("subsonicSlugLabel")}
          submitLabel={t("subsonicGenerate")}
          currentName={userName}
          onCreated={onListenerProfileCreated}
        >
          <p className="m-0">{t("subsonicPickSlugIntro")}</p>
        </ListenerSlugForm>
      </Modal>
    </SettingsSection>
  );
};

const SubsonicCredentialsForUser: React.FC = () => {
  const { user } = useAuthContext();
  const { subsonic } = useInstanceSettings();
  return user && subsonic ? (
    <SubsonicCredentials userId={user.id} userName={user.name} />
  ) : null;
};

export default SubsonicCredentialsForUser;
