import { QueryClient, useQueryClient } from "@tanstack/react-query";
import ProfileImportProgress, {
  ImportFailure,
} from "components/ManageArtist/ProfileImport/ProfileImportProgress";
import ProfileImportReview, {
  ImportChoices,
} from "components/ManageArtist/ProfileImport/ProfileImportReview";
import ProfileImportSource from "components/ManageArtist/ProfileImport/ProfileImportSource";
import { useDefaultCurrency } from "queries/instanceSettings";
import {
  QUERY_KEY_ARTISTS,
  QUERY_KEY_AUTH,
  QUERY_KEY_PROFILE_IMPORT,
  QUERY_KEY_TRACK_GROUPS,
} from "queries/queryKeys";
import React from "react";
import { useTranslation } from "react-i18next";
import { useBlocker } from "react-router-dom";
import { useAuthContext } from "state/AuthContext";
import { runStopReason } from "utils/profileImport/importErrors";
import { ImportPlan, ImportSession } from "utils/profileImport/importPlan";
import {
  ImportedProfile,
  ImportProgress,
  ImportReport,
  ImportResult,
  runImport,
} from "utils/profileImport/runImport";
import { useConfirm } from "utils/useConfirm";

import useImportTarget from "./useImportTarget";

const REFRESHED_QUERY_KEYS = [
  QUERY_KEY_AUTH,
  QUERY_KEY_ARTISTS,
  QUERY_KEY_TRACK_GROUPS,
  QUERY_KEY_PROFILE_IMPORT,
  "artistLocationTags",
];

const refreshImportedData = (queryClient: QueryClient) =>
  queryClient
    .invalidateQueries({
      predicate: (query) =>
        REFRESHED_QUERY_KEYS.some((key) => query.queryKey.includes(key)),
    })
    .catch(() => undefined);

const preventLeaving = (event: BeforeUnloadEvent) => {
  event.preventDefault();
  event.returnValue = "";
};

function Index() {
  const { t } = useTranslation("translation", { keyPrefix: "profileImport" });
  const { user } = useAuthContext();
  const defaultCurrency = useDefaultCurrency();
  const queryClient = useQueryClient();
  const { ask } = useConfirm();
  const [plan, setPlan] = React.useState<ImportPlan>();
  const [cameBack, setCameBack] = React.useState(false);
  const [isRunning, setIsRunning] = React.useState(false);
  const [progress, setProgress] = React.useState<ImportProgress>();
  const [result, setResult] = React.useState<ImportResult>();
  const [failure, setFailure] = React.useState<ImportFailure>();
  const [importedProfile, setImportedProfile] =
    React.useState<ImportedProfile>();
  const [lastChoices, setLastChoices] = React.useState<ImportChoices>();
  const {
    existingTarget,
    conflicts,
    deleted,
    canGrantToSubscribers,
    isLoading,
  } = useImportTarget(plan, importedProfile);
  const controller = React.useRef<AbortController>();
  const session = React.useRef<ImportSession>({});
  const isAsking = React.useRef(false);
  const blocker = useBlocker(isRunning);
  const blockerRef = React.useRef(blocker);
  blockerRef.current = blocker;

  React.useEffect(() => {
    if (!isRunning) {
      return;
    }
    window.addEventListener("beforeunload", preventLeaving);
    return () => window.removeEventListener("beforeunload", preventLeaving);
  }, [isRunning]);

  React.useEffect(() => () => controller.current?.abort(), []);

  React.useEffect(() => {
    if (blocker.state !== "blocked" || isAsking.current) {
      return;
    }
    isAsking.current = true;
    ask(t("leaveWhileImporting")).then((leave) => {
      isAsking.current = false;
      if (leave) {
        controller.current?.abort();
        blockerRef.current.proceed?.();
      } else {
        blockerRef.current.reset?.();
      }
    });
  }, [blocker.state, ask, t]);

  const start = async (choices: ImportChoices) => {
    if (!plan || !user) {
      return;
    }
    const run = new AbortController();
    controller.current = run;
    let profile: ImportedProfile | undefined;
    let report: ImportReport | undefined;
    setLastChoices(choices);
    setIsRunning(true);
    let outcome: { result?: ImportResult; failure?: ImportFailure } = {};
    try {
      outcome.result = await runImport({
        plan,
        ...choices,
        userId: user.id,
        queryClient,
        session: session.current,
        signal: run.signal,
        onProfile: (created) => {
          profile = created;
          setImportedProfile(created);
        },
        onProgress: setProgress,
        onReport: (latest) => {
          report = latest;
        },
      });
    } catch (e) {
      if (run.signal.aborted) {
        await refreshImportedData(queryClient);
        return;
      }
      console.error(e);
      outcome = {
        failure: {
          profile,
          report,
          reason: runStopReason(e),
        },
      };
    }
    await refreshImportedData(queryClient);
    setIsRunning(false);
    setResult(outcome.result);
    setFailure(outcome.failure);
  };

  const startAgain = () => {
    setFailure(undefined);
    setResult(undefined);
    setProgress(undefined);
  };

  const hasStarted = isRunning || !!result || !!failure;

  return (
    <div className="py-8 max-w-160 mx-auto">
      <h1>{t("title")}</h1>
      {!plan && (
        <ProfileImportSource onPlan={setPlan} focusOnMount={cameBack} />
      )}
      {plan && !hasStarted && isLoading && <p role="status">{t("reading")}</p>}
      {plan && !hasStarted && !isLoading && (
        <ProfileImportReview
          plan={plan}
          existingTarget={existingTarget}
          conflicts={conflicts}
          deleted={deleted}
          canGrantToSubscribers={canGrantToSubscribers}
          initialChoices={lastChoices}
          currency={user?.currency ?? defaultCurrency}
          onBack={() => {
            setCameBack(true);
            setLastChoices(undefined);
            setPlan(undefined);
          }}
          onStart={start}
        />
      )}
      {hasStarted && (
        <ProfileImportProgress
          progress={progress}
          result={result}
          failure={failure}
          onStartAgain={startAgain}
        />
      )}
    </div>
  );
}

export default Index;
