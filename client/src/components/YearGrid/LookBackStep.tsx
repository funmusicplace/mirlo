import Button from "components/common/Button";
import SegmentedRadioGroup from "components/common/SegmentedRadioGroup";
import { formatDate } from "components/TrackGroup/ReleaseDate";
import { uniq, upperFirst } from "lodash";
import { useInstanceSettings } from "queries/instanceSettings";
import React from "react";
import { useTranslation } from "react-i18next";
import { FaCheck } from "react-icons/fa";

import {
  Candidate,
  filterCandidates,
  groupByMonth,
  MAX_GRID_ITEMS,
  SOURCE_FILTERS,
  SourceFilter,
} from "./yearGridCandidates";

const SupportChips: React.FC<{ candidate: Candidate }> = ({ candidate }) => {
  const { t } = useTranslation("translation", { keyPrefix: "yearGrid" });
  return (
    <ul className="m-0 flex list-none flex-wrap gap-1 p-0 text-xs">
      {candidate.sources.map((source) => (
        <li
          key={source}
          className="rounded-full bg-(--mi-tint-color) px-2 py-0.5"
        >
          {source === "play"
            ? t("played", { count: candidate.plays })
            : t(`source${upperFirst(source)}`)}
        </li>
      ))}
    </ul>
  );
};

const LookBackTile: React.FC<{
  candidate: Candidate;
  isKept: boolean;
  isFull: boolean;
  onToggle: () => void;
}> = ({ candidate, isKept, isFull, onToggle }) => (
  <li className="flex w-32 flex-col gap-1">
    <button
      type="button"
      aria-pressed={isKept}
      disabled={!isKept && isFull}
      onClick={onToggle}
      className={`relative aspect-square w-full cursor-pointer overflow-hidden disabled:cursor-not-allowed rounded border-4 bg-(--mi-tint-x-color) p-0 ${isKept ? "border-(--mi-button-color)" : "border-transparent opacity-70 hover:opacity-100"}`}
    >
      {candidate.image && (
        <img
          src={candidate.image}
          alt=""
          loading="lazy"
          className="h-full w-full object-cover"
        />
      )}
      {isKept && (
        <span className="absolute top-1 right-1 flex h-6 w-6 items-center justify-center rounded-full bg-(--mi-button-color) text-(--mi-button-text-color)">
          <FaCheck aria-hidden />
        </span>
      )}
      <span className="sr-only">
        {[candidate.name, candidate.byline].filter(Boolean).join(", ")}
      </span>
    </button>
    <span className="text-sm font-bold leading-tight">{candidate.name}</span>
    {candidate.byline && (
      <span className="text-xs leading-tight">{candidate.byline}</span>
    )}
    <SupportChips candidate={candidate} />
  </li>
);

const NothingYet: React.FC = () => {
  const { t } = useTranslation("translation", { keyPrefix: "yearGrid" });
  const { name } = useInstanceSettings();
  return <p>{t("nothingYet", { instanceName: name })}</p>;
};

const LookBackStep: React.FC<{
  year: number;
  candidates: Candidate[];
  kept: number[];
  onToggle: (id: number) => void;
  onKeepAll: (ids: number[]) => void;
}> = ({ year, candidates, kept, onToggle, onKeepAll }) => {
  const { t, i18n } = useTranslation("translation", { keyPrefix: "yearGrid" });
  const [filter, setFilter] = React.useState<SourceFilter>("all");
  const groups = groupByMonth(filterCandidates(candidates, filter));
  const monthName = (month: number) =>
    formatDate({
      date: new Date(Date.UTC(year, month)).toISOString(),
      options: { month: "long", timeZone: "UTC" },
      i18n,
    });

  if (candidates.length === 0) {
    return <NothingYet />;
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="m-0">{t("lookBackIntro", { year })}</p>
      <div className="flex flex-wrap items-center gap-3">
        <span id="year-grid-filter">{t("filterLabel")}</span>
        <SegmentedRadioGroup<SourceFilter>
          name="year-grid-filter"
          idPrefix="year-grid-filter"
          ariaLabelledBy="year-grid-filter"
          size="compact"
          value={filter}
          onChange={setFilter}
          options={SOURCE_FILTERS.map((value) => ({
            value,
            label: t(`filter${upperFirst(value)}`),
          }))}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="compact"
          onClick={() =>
            onKeepAll(
              uniq([
                ...kept,
                ...groups.flatMap((g) => g.candidates.map((c) => c.id)),
              ]).slice(0, MAX_GRID_ITEMS)
            )
          }
        >
          {t("keepEverything")}
        </Button>
        <Button
          type="button"
          size="compact"
          variant="outlined"
          disabled={kept.length === 0}
          onClick={() => onKeepAll([])}
        >
          {t("clear")}
        </Button>
      </div>
      {groups.length === 0 && <p className="m-0">{t("filterEmpty")}</p>}
      <div className="flex flex-wrap gap-x-8 gap-y-6">
        {groups.map((group) => (
          <section key={group.month} className="max-w-full">
            <h3 className="mb-2!">{monthName(group.month)}</h3>
            <ul className="m-0 flex list-none flex-wrap gap-4 p-0">
              {group.candidates.map((candidate) => (
                <LookBackTile
                  key={candidate.id}
                  candidate={candidate}
                  isKept={kept.includes(candidate.id)}
                  isFull={kept.length >= MAX_GRID_ITEMS}
                  onToggle={() => onToggle(candidate.id)}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
};

export default LookBackStep;
