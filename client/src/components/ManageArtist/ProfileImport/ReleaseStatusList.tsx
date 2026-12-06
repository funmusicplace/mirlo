import { SelectEl } from "components/common/Select";
import React from "react";
import { useTranslation } from "react-i18next";
import {
  ImportRelease,
  ImportReleaseStatus,
} from "utils/profileImport/importPlan";

const STATUSES: ImportReleaseStatus[] = ["published", "unlisted", "draft"];

const StatusOptions: React.FC = () => {
  const { t } = useTranslation("translation", { keyPrefix: "profileImport" });
  return (
    <>
      {STATUSES.map((status) => (
        <option key={status} value={status}>
          {t(`status.${status}`)}
        </option>
      ))}
    </>
  );
};

const CHOICE_KEYS = {
  conflict: { question: "slugConflict", keep: "importSeparately" },
  deleted: { question: "deletedBefore", keep: "importAgain" },
} as const;

const ImportChoice: React.FC<{
  kind: keyof typeof CHOICE_KEYS;
  release: ImportRelease;
  index: number;
  isSkipped: boolean;
  onSkippedChange: (isSkipped: boolean) => void;
}> = ({ kind, release, index, isSkipped, onSkippedChange }) => {
  const { t } = useTranslation("translation", { keyPrefix: "profileImport" });
  return (
    <div className="flex w-full flex-col gap-1">
      <label htmlFor={`input-import-choice-${index}`} className="text-sm">
        {t(CHOICE_KEYS[kind].question, {
          title: release.title || t("untitled"),
        })}
      </label>
      <SelectEl
        id={`input-import-choice-${index}`}
        value={isSkipped ? "skip" : "keep"}
        onChange={(event) => onSkippedChange(event.target.value === "skip")}
      >
        <option value="keep">{t(CHOICE_KEYS[kind].keep)}</option>
        <option value="skip">{t("skipRelease")}</option>
      </SelectEl>
    </div>
  );
};

const choiceKind = (
  key: string,
  conflicts: string[],
  deleted: string[]
): keyof typeof CHOICE_KEYS | undefined => {
  if (deleted.includes(key)) {
    return "deleted";
  }
  return conflicts.includes(key) ? "conflict" : undefined;
};

const ReleaseStatusList: React.FC<{
  releases: ImportRelease[];
  statuses: Record<string, ImportReleaseStatus>;
  onChange: React.Dispatch<
    React.SetStateAction<Record<string, ImportReleaseStatus>>
  >;
  conflicts: string[];
  deleted: string[];
  skipped: string[];
  onSkippedChange: React.Dispatch<React.SetStateAction<string[]>>;
}> = ({
  releases,
  statuses,
  onChange,
  conflicts,
  deleted,
  skipped,
  onSkippedChange,
}) => {
  const { t } = useTranslation("translation", { keyPrefix: "profileImport" });

  return (
    <div
      role="group"
      aria-labelledby="label-import-releases"
      aria-describedby="hint-import-releases"
    >
      <h3 id="label-import-releases">
        {t("releaseCount", { count: releases.length })}
      </h3>
      <p id="hint-import-releases" className="mb-4">
        {t("releasesHint")}
      </p>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <label htmlFor="input-import-status-all">{t("setAll")}</label>
        <SelectEl
          id="input-import-status-all"
          value=""
          onChange={(event) =>
            onChange(
              Object.fromEntries(
                releases.map((release) => [
                  release.key,
                  event.target.value as ImportReleaseStatus,
                ])
              )
            )
          }
        >
          <option value="" disabled>
            {t("chooseStatus")}
          </option>
          <StatusOptions />
        </SelectEl>
      </div>
      <ul className="flex flex-col gap-2">
        {releases.map((release, index) => {
          const kind = choiceKind(release.key, conflicts, deleted);
          return (
            <li
              key={release.key}
              className="flex flex-wrap items-center justify-between gap-2"
            >
              <label htmlFor={`input-import-status-${index}`}>
                {release.title || t("untitled")}
                <span className="opacity-0">.</span>
                <span className="text-sm text-(--mi-secondary-text-color)">
                  {" "}
                  {t("trackCount", { count: release.tracks.length })}
                </span>
              </label>
              <SelectEl
                id={`input-import-status-${index}`}
                disabled={skipped.includes(release.key)}
                value={statuses[release.key]}
                onChange={(event) =>
                  onChange((current) => ({
                    ...current,
                    [release.key]: event.target.value as ImportReleaseStatus,
                  }))
                }
              >
                <StatusOptions />
              </SelectEl>
              {kind && (
                <ImportChoice
                  kind={kind}
                  release={release}
                  index={index}
                  isSkipped={skipped.includes(release.key)}
                  onSkippedChange={(isSkipped) =>
                    onSkippedChange((current) =>
                      isSkipped
                        ? [...current, release.key]
                        : current.filter((key) => key !== release.key)
                    )
                  }
                />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
};

export default ReleaseStatusList;
