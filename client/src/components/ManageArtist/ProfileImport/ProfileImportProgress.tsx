import Box from "components/common/Box";
import Button, { ButtonLink } from "components/common/Button";
import ProgressBar from "components/common/ProgressBar";
import { compact } from "lodash";
import React from "react";
import { useTranslation } from "react-i18next";
import { formatNameList } from "utils/artist";
import { RunStopReason } from "utils/profileImport/importErrors";
import { PostReport } from "utils/profileImport/importPosts";
import { ReleaseReport } from "utils/profileImport/importReleases";
import {
  ImportedProfile,
  ImportProgress,
  ImportReport,
  ImportResult,
} from "utils/profileImport/runImport";

export type ImportFailure = {
  profile?: ImportedProfile;
  report?: ImportReport;
  reason: RunStopReason;
};

const STOP_REASON_KEYS = {
  connectionLost: "stoppedConnectionLost",
  loggedOut: "stoppedLoggedOut",
  serverBusy: "stoppedServerBusy",
  filesUnreadable: "stoppedFilesUnreadable",
} as const;

const DRAFT_REASON_KEYS = {
  noCover: "draftNoCover",
  coverFailed: "draftCoverFailed",
  noTracks: "draftNoTracks",
  failedTracks: "draftFailedTracks",
  publishFailed: "draftPublishFailed",
} as const;

const PROFILE_STEP_KEYS = {
  details: "profileDetailsFailed",
  avatar: "avatarFailed",
  background: "bannerFailed",
  location: "locationFailed",
} as const;

const useReportMessages = () => {
  const { t, i18n } = useTranslation("translation", {
    keyPrefix: "profileImport",
  });
  const list = (items: string[]) => formatNameList(items, i18n.language);
  const releaseMessages = (release: ReleaseReport) => {
    const title = release.title || t("untitled");
    if (release.failed) {
      return [t("failedRelease", { title })];
    }
    if (release.alreadyImported) {
      return [t("alreadyImported", { title })];
    }
    return [
      ...(release.unsupportedFiles.length > 0
        ? [
            t("unsupportedFiles", {
              title,
              list: list(release.unsupportedFiles),
            }),
          ]
        : []),
      ...(release.failedTracks.length > 0
        ? [t("failedTracks", { title, list: list(release.failedTracks) })]
        : []),
      ...(release.tracksWithoutAudio > 0
        ? [
            t("tracksWithoutAudio", {
              title,
              count: release.tracksWithoutAudio,
            }),
          ]
        : []),
      ...(release.draftReason
        ? [t(DRAFT_REASON_KEYS[release.draftReason], { title })]
        : []),
    ];
  };
  const postMessages = ({ title, ...post }: PostReport) =>
    compact([
      post.alreadyImported && t("alreadyImported", { title }),
      post.failed && t("postFailed", { title }),
      post.keptAsDraft && t("postKeptDraft", { title }),
    ]);
  return ({ profile, releases, posts = [] }: ImportReport) => [
    ...(profile?.failedSteps ?? []).map((step) => t(PROFILE_STEP_KEYS[step])),
    ...(profile?.takenSlug
      ? [t("slugTaken", { slug: profile.takenSlug })]
      : []),
    ...releases.flatMap(releaseMessages),
    ...posts.flatMap(postMessages),
  ];
};

const ReportMessages: React.FC<{ report?: ImportReport }> = ({ report }) => {
  const reportMessages = useReportMessages();
  const messages = report ? reportMessages(report) : [];
  if (messages.length === 0) {
    return null;
  }
  return (
    <Box variant="warning">
      <ul className="flex list-disc flex-col gap-1 pl-4">
        {messages.map((message, index) => (
          <li key={index}>{message}</li>
        ))}
      </ul>
    </Box>
  );
};

const ProfileLink: React.FC<{ artistId: number }> = ({ artistId }) => {
  const { t } = useTranslation("translation", { keyPrefix: "profileImport" });
  return (
    <ButtonLink to={`/manage/artists/${artistId}/customize`}>
      {t("goToProfile")}
    </ButtonLink>
  );
};

const ProfileImportProgress: React.FC<{
  progress?: ImportProgress;
  result?: ImportResult;
  failure?: ImportFailure;
  onStartAgain: () => void;
}> = ({ progress, result, failure, onStartAgain }) => {
  const { t } = useTranslation("translation", { keyPrefix: "profileImport" });
  const focusOnMount = React.useCallback(
    (element: HTMLElement | null) => element?.focus(),
    []
  );

  if (failure) {
    return (
      <div className="flex flex-col gap-4">
        <Box variant="warning" role="alert">
          <p ref={focusOnMount} tabIndex={-1}>
            {failure.reason !== "other"
              ? t(STOP_REASON_KEYS[failure.reason])
              : t(failure.profile ? "interrupted" : "stoppedOther")}
          </p>
        </Box>
        <ReportMessages report={failure.report} />
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={onStartAgain}>
            {t("startAgain")}
          </Button>
          {failure.profile && <ProfileLink artistId={failure.profile.id} />}
        </div>
      </div>
    );
  }

  if (!result) {
    const label =
      progress?.step === "release" || progress?.step === "post"
        ? t("importingRelease", {
            title: progress.title || t("untitled"),
            index: progress.index + 1,
            total: progress.total,
          })
        : t("importingProfile");
    return (
      <div className="flex flex-col gap-2" role="status" aria-live="polite">
        <p ref={focusOnMount} tabIndex={-1}>
          {label}
        </p>
        {progress?.step === "release" && (
          <ProgressBar
            label={label}
            value={progress.track}
            max={progress.trackCount}
          />
        )}
        <p className="text-sm">{t("keepPageOpen")}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <h2 ref={focusOnMount} tabIndex={-1}>
        {t("done")}
      </h2>
      <ReportMessages report={result} />
      <div>
        <ProfileLink artistId={result.artistId} />
      </div>
    </div>
  );
};

export default ProfileImportProgress;
