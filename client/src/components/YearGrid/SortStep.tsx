import { DndContext } from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import Button from "components/common/Button";
import { upperFirst } from "lodash";
import React from "react";
import { useTranslation } from "react-i18next";
import { AiOutlineDrag } from "react-icons/ai";
import useSortableReorder from "utils/useSortableReorder";

import { Candidate, SORT_KEYS, sortCandidates } from "./yearGridCandidates";

const SortRow: React.FC<{ candidate: Candidate; rank: number }> = ({
  candidate,
  rank,
}) => {
  const { t } = useTranslation("translation", { keyPrefix: "yearGrid" });
  const {
    attributes,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
  } = useSortable({ id: candidate.id });

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className="flex items-center gap-3 rounded border border-(--mi-tint-x-color) bg-(--mi-background-color) p-2"
    >
      <span className="w-6 text-right font-bold">{rank}</span>
      <span className="h-12 w-12 shrink-0 overflow-hidden bg-(--mi-tint-x-color)">
        {candidate.image && (
          <img
            src={candidate.image}
            alt=""
            className="h-full w-full object-cover"
          />
        )}
      </span>
      <span className="flex min-w-0 grow flex-col">
        <span className="truncate font-bold">{candidate.name}</span>
        {candidate.byline && (
          <span className="truncate text-sm">{candidate.byline}</span>
        )}
      </span>
      <Button
        type="button"
        variant="transparent"
        onlyIcon
        startIcon={<AiOutlineDrag />}
        ref={setActivatorNodeRef}
        aria-label={t("move", { name: candidate.name })}
        className="cursor-grab touch-none"
        {...attributes}
        {...listeners}
      />
    </li>
  );
};

const SortStep: React.FC<{
  kept: Candidate[];
  onReorder: (ids: number[]) => void;
}> = ({ kept, onReorder }) => {
  const { t } = useTranslation("translation", { keyPrefix: "yearGrid" });
  const {
    items = [],
    sensors,
    onDragEnd,
  } = useSortableReorder(kept, async (ids) => onReorder(ids));

  if (kept.length === 0) {
    return <p>{t("keepSomethingFirst")}</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="m-0">{t("sortIntro")}</p>
      <div className="flex flex-wrap items-center gap-2">
        <span>{t("startFrom")}</span>
        {SORT_KEYS.map((key) => (
          <Button
            key={key}
            type="button"
            size="compact"
            variant="outlined"
            onClick={() =>
              onReorder(sortCandidates(kept, key).map((c) => c.id))
            }
          >
            {t(`sort${upperFirst(key)}`)}
          </Button>
        ))}
      </div>
      <DndContext sensors={sensors} onDragEnd={onDragEnd}>
        <SortableContext items={items} strategy={verticalListSortingStrategy}>
          <ol className="m-0 flex list-none flex-col gap-2 p-0">
            {items.map((candidate, index) => (
              <SortRow
                key={candidate.id}
                candidate={candidate}
                rank={index + 1}
              />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
    </div>
  );
};

export default SortStep;
