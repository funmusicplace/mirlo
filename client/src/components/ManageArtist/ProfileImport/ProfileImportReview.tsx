import Box from "components/common/Box";
import Button from "components/common/Button";
import ContentPolicyConfirmationText from "components/common/ContentPolicyConfirmationText";
import { CheckBoxLabel } from "components/common/FormCheckbox";
import { InputEl } from "components/common/Input";
import SegmentedRadioGroup from "components/common/SegmentedRadioGroup";
import React from "react";
import { useTranslation } from "react-i18next";
import {
  ImportPlan,
  ImportReleaseStatus,
} from "utils/profileImport/importPlan";
import { ImportOptions } from "utils/profileImport/importReleases";
import {
  defaultStatuses,
  ExistingImportTarget,
  ImportTarget,
} from "utils/profileImport/runImport";

import {
  CurrencyWarning,
  SiteArtistsWarning,
  UnsupportedAudioWarning,
} from "./ImportReviewWarnings";
import ReleaseStatusList from "./ReleaseStatusList";

export type ImportChoices = {
  includeMusic: boolean;
  target: ImportTarget;
  statuses: Record<string, ImportReleaseStatus>;
  skipped: string[];
  options: ImportOptions;
};

const contentAllKey = (plan: ImportPlan) => {
  if (!plan.posts?.length) {
    return "contentAll";
  }
  return plan.releases.length > 0
    ? "contentAllWithPosts"
    : "contentProfileAndPosts";
};

const hasMusicOrPosts = (plan: ImportPlan) =>
  plan.releases.length > 0 || !!plan.posts?.length;

const initialReviewState = (
  plan: ImportPlan,
  initialChoices: ImportChoices | undefined,
  deleted: string[]
) => ({
  includeMusic: initialChoices?.includeMusic ?? hasMusicOrPosts(plan),
  statuses: initialChoices?.statuses ?? defaultStatuses(plan.releases),
  skipped: initialChoices?.skipped ?? deleted,
  grantToSubscribers: initialChoices?.options.grantToSubscribers ?? false,
  name:
    initialChoices?.target.kind === "new"
      ? initialChoices.target.name
      : plan.profile.name,
});

const GrantToSubscribers: React.FC<{
  checked: boolean;
  onChange: (checked: boolean) => void;
}> = ({ checked, onChange }) => {
  const { t } = useTranslation("translation", { keyPrefix: "profileImport" });
  return (
    <div>
      <CheckBoxLabel htmlFor="input-import-grant-to-subscribers">
        <InputEl
          id="input-import-grant-to-subscribers"
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          aria-describedby="hint-import-grant-to-subscribers"
        />
        {t("grantToSubscribers")}
      </CheckBoxLabel>
      <small id="hint-import-grant-to-subscribers" className="ml-6 block">
        {t("grantToSubscribersHint")}
      </small>
    </div>
  );
};

const ContentPolicyConfirmation: React.FC<{
  checked: boolean;
  onChange: (checked: boolean) => void;
}> = ({ checked, onChange }) => (
  <CheckBoxLabel htmlFor="input-import-content-policy">
    <InputEl
      id="input-import-content-policy"
      type="checkbox"
      checked={checked}
      onChange={(event) => onChange(event.target.checked)}
    />
    <span>
      <ContentPolicyConfirmationText />
    </span>
  </CheckBoxLabel>
);

const ProfileImportReview: React.FC<{
  plan: ImportPlan;
  existingTarget?: ExistingImportTarget;
  conflicts: string[];
  deleted: string[];
  canGrantToSubscribers: boolean;
  initialChoices?: ImportChoices;
  currency?: string;
  onBack: () => void;
  onStart: (choices: ImportChoices) => void;
}> = ({
  plan,
  existingTarget,
  conflicts,
  deleted,
  canGrantToSubscribers,
  initialChoices,
  currency,
  onBack,
  onStart,
}) => {
  const { t } = useTranslation("translation", { keyPrefix: "profileImport" });
  const [initial] = React.useState(() =>
    initialReviewState(plan, initialChoices, deleted)
  );
  const [includeMusic, setIncludeMusic] = React.useState(initial.includeMusic);
  const [statuses, setStatuses] = React.useState(initial.statuses);
  const [skipped, setSkipped] = React.useState(initial.skipped);
  const [grantToSubscribers, setGrantToSubscribers] = React.useState(
    initial.grantToSubscribers
  );
  const [confirmed, setConfirmed] = React.useState(false);
  const [name, setName] = React.useState(initial.name);
  const focusOnMount = React.useCallback(
    (element: HTMLElement | null) => element?.focus(),
    []
  );

  return (
    <div className="flex flex-col gap-6">
      <h2 ref={focusOnMount} tabIndex={-1}>
        {t("reviewTitle")}
      </h2>

      {hasMusicOrPosts(plan) && (
        <div>
          <p id="label-import-content" className="mb-2">
            {t("contentLabel")}
          </p>
          <SegmentedRadioGroup
            name="importContent"
            idPrefix="input-import-content"
            ariaLabelledBy="label-import-content"
            value={includeMusic ? "all" : "profile"}
            onChange={(value) => setIncludeMusic(value === "all")}
            options={[
              {
                value: "all",
                label: t(contentAllKey(plan)),
              },
              { value: "profile", label: t("contentProfile") },
            ]}
          />
        </div>
      )}

      {existingTarget ? (
        <Box variant="info">
          {t("existingProfileNote", { name: existingTarget.name })}
        </Box>
      ) : (
        <div>
          <label htmlFor="input-import-name" className="mb-2 block">
            {t("profileName")}
          </label>
          <InputEl
            id="input-import-name"
            value={name}
            maxLength={160}
            required
            onChange={(event) => setName(event.target.value)}
          />
        </div>
      )}

      <SiteArtistsWarning plan={plan} />

      {includeMusic && <UnsupportedAudioWarning plan={plan} />}

      {includeMusic && <CurrencyWarning plan={plan} currency={currency} />}

      {includeMusic && (
        <ReleaseStatusList
          releases={plan.releases}
          statuses={statuses}
          onChange={setStatuses}
          conflicts={conflicts}
          deleted={deleted}
          skipped={skipped}
          onSkippedChange={setSkipped}
        />
      )}

      {includeMusic && !!plan.posts?.length && (
        <p>{t("postsNote", { count: plan.posts.length })}</p>
      )}

      {includeMusic && canGrantToSubscribers && (
        <GrantToSubscribers
          checked={grantToSubscribers}
          onChange={setGrantToSubscribers}
        />
      )}

      {!existingTarget && (
        <ContentPolicyConfirmation
          checked={confirmed}
          onChange={setConfirmed}
        />
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outlined" onClick={onBack}>
          {t("back")}
        </Button>
        <Button
          type="button"
          disabled={!existingTarget && (!confirmed || !name.trim())}
          onClick={() =>
            onStart({
              includeMusic,
              statuses,
              skipped,
              options: {
                grantToSubscribers: canGrantToSubscribers && grantToSubscribers,
              },
              target: existingTarget ?? { kind: "new", name: name.trim() },
            })
          }
        >
          {t("startImport")}
        </Button>
      </div>
    </div>
  );
};

export default ProfileImportReview;
