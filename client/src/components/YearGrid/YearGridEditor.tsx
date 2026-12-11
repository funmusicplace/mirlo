import { useQuery } from "@tanstack/react-query";
import { resolveColors } from "components/ArtistColorsProvider";
import Button, { ButtonLink } from "components/common/Button";
import SegmentedRadioGroup from "components/common/SegmentedRadioGroup";
import SideNav, { SideNavLayout } from "components/common/SideNav";
import { keyBy, upperFirst, xor } from "lodash";
import { queryArtist } from "queries";
import type { ManagedArtist } from "queries/artists";
import {
  queryManagedYearGrid,
  querySupportedProfiles,
  useSaveYearGridMutation,
} from "queries/yearGrids";
import React from "react";
import { useTranslation } from "react-i18next";
import useErrorHandler from "services/useErrorHandler";
import { useSnackbar } from "state/SnackbarContext";
import {
  ARTIST_THEME_PROFILE,
  deriveThemeVariables,
} from "utils/themeVariables";

import LookBackStep from "./LookBackStep";
import SayItStep from "./SayItStep";
import SortStep from "./SortStep";
import {
  candidatesFor,
  MAX_GRID_ITEMS,
  toYearGrid,
} from "./yearGridCandidates";
import YearGridCard from "./YearGridCard";
import { PublishedYearGridShareActions } from "./YearGridShareActions";

type Kind = YearGrid["kind"];
const STEPS = ["lookBack", "sort", "sayIt"] as const;

const KeptCount: React.FC<{ count: number }> = ({ count }) => {
  const { t } = useTranslation("translation", { keyPrefix: "yearGrid" });
  const isFull = count >= MAX_GRID_ITEMS;
  return (
    <p
      aria-live="polite"
      className={`m-0 text-sm ${isFull ? "font-bold text-(--mi-warning-color)" : ""}`}
    >
      <span>{t("kept", { count, max: MAX_GRID_ITEMS })}</span>
      {isFull && <span className="block font-normal">{t("atLimit")}</span>}
    </p>
  );
};

const EditorActions: React.FC<{
  step: number;
  onStep: (step: number) => void;
  keptCount: number;
  isPublished: boolean;
  canSave: boolean;
  canPublish: boolean;
  onSave: (published: boolean) => void;
  profileSlug?: string;
  year: string;
}> = ({
  step,
  onStep,
  keptCount,
  isPublished,
  canSave,
  canPublish,
  onSave,
  profileSlug,
  year,
}) => {
  const { t } = useTranslation("translation", { keyPrefix: "yearGrid" });
  const isLastStep = step === STEPS.length - 1;
  return (
    <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-(--mi-tint-x-color) bg-(--mi-background-color) p-3 shadow-md">
      <div className="flex flex-wrap gap-2">
        {step > 0 && (
          <Button
            type="button"
            variant="outlined"
            onClick={() => onStep(step - 1)}
          >
            {t("back")}
          </Button>
        )}
        <Button
          type="button"
          variant="outlined"
          disabled={!canSave}
          onClick={() => onSave(false)}
        >
          {t(isPublished ? "unpublish" : "saveDraft")}
        </Button>
      </div>
      <KeptCount count={keptCount} />
      <div className="flex flex-wrap items-center gap-2">
        {isPublished && profileSlug && (
          <>
            <ButtonLink to={`/${profileSlug}/${year}`} variant="outlined">
              {t("seeIt")}
            </ButtonLink>
            <PublishedYearGridShareActions
              profileSlug={profileSlug}
              year={year}
            />
          </>
        )}
        {isLastStep ? (
          <Button
            type="button"
            disabled={!canSave || !canPublish}
            onClick={() => onSave(true)}
          >
            {t(isPublished ? "update" : "publish")}
          </Button>
        ) : (
          <Button type="button" onClick={() => onStep(step + 1)}>
            {t("next")}
          </Button>
        )}
      </div>
    </div>
  );
};

const initialKept = (draft: SavedYearGrid | null) => ({
  ARTISTS: [],
  RELEASES: [],
  ...(draft && { [draft.kind]: draft.items }),
});

type EditorProps = {
  profile: ManagedArtist;
  userId: number;
  year: string;
};

const YearGridEditorForm: React.FC<
  EditorProps & { draft: SavedYearGrid | null }
> = ({ profile, userId, year, draft }) => {
  const { t } = useTranslation("translation", { keyPrefix: "yearGrid" });
  const snackbar = useSnackbar();
  const errorHandler = useErrorHandler();
  const { data: supported = [], isSuccess: hasSupported } = useQuery(
    querySupportedProfiles({ userId, year })
  );
  const { data: publicProfile } = useQuery(
    queryArtist({ artistSlug: profile.urlSlug })
  );
  const { mutateAsync: save, isPending: isSaving } = useSaveYearGridMutation();

  const [step, setStep] = React.useState(0);
  const [kind, setKind] = React.useState<Kind>(draft?.kind ?? "RELEASES");
  const [kept, setKept] = React.useState<Record<Kind, number[]>>(() =>
    initialKept(draft)
  );
  const [headline, setHeadline] = React.useState(draft?.headline ?? "");
  const [description, setDescription] = React.useState(draft?.description);

  const yearNumber = Number(year);
  const candidates = React.useMemo(
    () => candidatesFor(supported, kind),
    [supported, kind]
  );
  const keptCandidates = React.useMemo(() => {
    const byId = keyBy(candidates, "id");
    return kept[kind].flatMap((id) => byId[id] ?? []);
  }, [candidates, kept, kind]);
  const keptIds = keptCandidates.map((c) => c.id);
  const setKeptIds = (ids: number[]) =>
    setKept((current) => ({ ...current, [kind]: ids }));
  const grid = toYearGrid(yearNumber, kind, keptCandidates, {
    headline,
    description,
  });

  const isPublished = !!draft?.publishedAt;
  const onSave = async (published: boolean) => {
    try {
      await save({
        profileId: profile.id,
        year,
        kind,
        items: keptIds,
        headline: grid.headline,
        description: grid.description,
        published,
      });
      snackbar(t(published ? "publishedNotice" : "saved"), {
        type: "success",
      });
    } catch (e) {
      errorHandler(e);
    }
  };

  const previewStyle = deriveThemeVariables(
    resolveColors(publicProfile?.properties?.colors),
    ARTIST_THEME_PROFILE
  ) as React.CSSProperties;

  return (
    <div className="flex w-full flex-col gap-6">
      <h1>{t("editorTitle", { year })}</h1>
      <div className="flex flex-wrap items-center gap-3">
        <span id="year-grid-kind">{t("kindLabel")}</span>
        <SegmentedRadioGroup<Kind>
          name="year-grid-kind"
          idPrefix="year-grid-kind"
          ariaLabelledBy="year-grid-kind"
          size="compact"
          value={kind}
          onChange={setKind}
          options={[
            { value: "RELEASES", label: t("kindReleases") },
            { value: "ARTISTS", label: t("kindArtists") },
          ]}
        />
      </div>
      <SideNavLayout navWidth="10rem">
        <SideNav
          ariaLabel={t("stepsLabel")}
          ariaCurrentValue="step"
          items={STEPS.map((key, index) => ({
            key,
            label: t("stepLabel", {
              number: index + 1,
              step: t(`step${upperFirst(key)}`),
            }),
            isActive: index === step,
            onClick: () => setStep(index),
          }))}
        />
        <div className="flex min-w-0 flex-col gap-6 lg:flex-row lg:items-start">
          <div className="flex min-w-0 grow flex-col gap-6">
            {step === 0 && (
              <LookBackStep
                year={yearNumber}
                candidates={candidates}
                kept={keptIds}
                onToggle={(id) => setKeptIds(xor(keptIds, [id]))}
                onKeepAll={setKeptIds}
              />
            )}
            {step === 1 && (
              <SortStep kept={keptCandidates} onReorder={setKeptIds} />
            )}
            {step === 2 && (
              <SayItStep
                year={yearNumber}
                headline={headline}
                onChange={setHeadline}
                description={description}
                onDescriptionChange={setDescription}
              />
            )}
            <EditorActions
              step={step}
              keptCount={keptIds.length}
              onStep={setStep}
              isPublished={isPublished}
              canSave={!isSaving && hasSupported}
              canPublish={keptCandidates.length > 0}
              onSave={onSave}
              profileSlug={profile.urlSlug}
              year={year}
            />
          </div>
          <aside
            aria-label={t("preview")}
            className="w-full max-w-80 shrink-0 self-center lg:sticky lg:top-[calc(var(--header-cover-sticky-height,0px)+1rem)] lg:self-start"
            style={previewStyle}
          >
            <YearGridCard
              grid={grid}
              profile={profile}
              className="shadow-lg"
              isLinked={false}
              onReorder={setKeptIds}
            />
            <p className="mt-2 mb-0 text-sm">{t("dragTiles")}</p>
            <ButtonLink
              to={`/manage/artists/${profile.id}/customize`}
              variant="link"
              size="compact"
              className="mt-3"
            >
              {t("changeLook")}
            </ButtonLink>
          </aside>
        </div>
      </SideNavLayout>
    </div>
  );
};

const YearGridEditor: React.FC<EditorProps> = (props) => {
  const { data: draft, isPending } = useQuery(
    queryManagedYearGrid({ profileId: props.profile.id, year: props.year })
  );
  if (isPending) {
    return null;
  }
  return <YearGridEditorForm {...props} draft={draft ?? null} />;
};

export default YearGridEditor;
