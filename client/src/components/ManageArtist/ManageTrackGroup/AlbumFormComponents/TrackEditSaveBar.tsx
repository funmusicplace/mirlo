import styled from "@emotion/styled";
import { ArtistButton } from "components/Artist/ArtistButtons";
import React from "react";
import { useFormContext } from "react-hook-form";
import { useTranslation } from "react-i18next";

import { bp } from "../../../../constants";

const FLOATING_ACTIONS_OFFSET_VARIABLES = [
  "--player-actions-bottom-offset",
  "--fixed-actions-bottom-offset",
];

const Bar = styled.div`
  position: sticky;
  z-index: 2;
  bottom: var(--player-height, 0px);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 0.75rem;
  padding: 0.875rem 1.5rem;
  border-top: 1px solid var(--mi-tint-x-color);
  background: var(--mi-background-color);

  @media screen and (max-width: ${bp.medium}px) {
    padding: 0.75rem 1rem;

    > button {
      flex: 1 1 0;
    }
  }
`;

const TrackEditSaveBar: React.FC<{
  isSaving: boolean;
  onCancel: () => void;
  onSave: () => void;
}> = ({ isSaving, onCancel, onSave }) => {
  const { t } = useTranslation("translation", { keyPrefix: "manageAlbum" });
  const { watch, formState } = useFormContext<{ title: string }>();
  const title = watch("title");
  const barRef = React.useRef<HTMLDivElement>(null);
  const unsavedId = `unsaved-${React.useId().replace(/:/g, "")}`;
  const describedBy = formState.isDirty ? unsavedId : undefined;

  React.useEffect(() => {
    const bar = barRef.current;
    if (!bar) {
      return;
    }
    const rootStyle = document.documentElement.style;
    const observer = new ResizeObserver(() => {
      const coveredHeight = `var(--player-height, 0px) + ${bar.getBoundingClientRect().height}px`;
      FLOATING_ACTIONS_OFFSET_VARIABLES.forEach((variable) =>
        rootStyle.setProperty(variable, `calc(${coveredHeight} + 0.5rem)`)
      );
      rootStyle.setProperty("scroll-padding-bottom", `calc(${coveredHeight})`);
    });
    observer.observe(bar);
    return () => {
      observer.disconnect();
      FLOATING_ACTIONS_OFFSET_VARIABLES.forEach((variable) =>
        rootStyle.removeProperty(variable)
      );
      rootStyle.removeProperty("scroll-padding-bottom");
    };
  }, []);

  return (
    <Bar ref={barRef}>
      <div className="mr-auto flex min-w-0 items-center gap-3 max-md:basis-full md:flex-1 md:basis-0">
        <span className="truncate font-semibold">{title}</span>
        {formState.isDirty && (
          <span className="inline-flex shrink-0 items-center gap-2 text-sm">
            <span
              aria-hidden="true"
              className="size-2 rounded-full bg-(--mi-button-color)"
            />
            <span id={unsavedId}>{t("unsavedTrackChanges")}</span>
          </span>
        )}
      </div>
      <ArtistButton
        type="button"
        variant="outlined"
        onClick={onCancel}
        aria-describedby={describedBy}
      >
        {t("cancelChanges")}
      </ArtistButton>
      <ArtistButton
        type="button"
        onClick={onSave}
        isLoading={isSaving}
        aria-describedby={describedBy}
      >
        {t("saveTrack")}
      </ArtistButton>
    </Bar>
  );
};

export default TrackEditSaveBar;
