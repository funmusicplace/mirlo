import Button from "components/common/Button";
import { InputEl } from "components/common/Input";
import TextArea from "components/common/TextArea";
import React from "react";
import { useTranslation } from "react-i18next";

const PROMPTS = ["prompt1", "prompt2", "prompt3"];
const DESCRIPTION_MAX_LENGTH = 150;

const SayItStep: React.FC<{
  year: number;
  headline: string;
  onChange: (headline: string) => void;
  description?: string | null;
  onDescriptionChange: (description: string) => void;
}> = ({ year, headline, onChange, description, onDescriptionChange }) => {
  const { t } = useTranslation("translation", { keyPrefix: "yearGrid" });
  const descriptionText = description ?? "";

  return (
    <div className="flex flex-col gap-3">
      <label htmlFor="year-grid-headline" className="font-bold">
        {t("headlineLabel")}
      </label>
      <InputEl
        id="year-grid-headline"
        value={headline}
        maxLength={80}
        aria-describedby="year-grid-headline-hint"
        onChange={(e) => onChange(e.target.value)}
      />
      <small id="year-grid-headline-hint">{t("headlineHint", { year })}</small>
      <div className="flex flex-wrap items-center gap-2">
        <span>{t("prompts")}</span>
        {PROMPTS.map((key) => (
          <Button
            key={key}
            type="button"
            size="compact"
            variant="outlined"
            onClick={() => onChange(t(key))}
          >
            {t(key)}
          </Button>
        ))}
      </div>
      <label htmlFor="year-grid-description" className="font-bold">
        {t("descriptionLabel")}
      </label>
      <TextArea
        id="year-grid-description"
        value={descriptionText}
        maxLength={DESCRIPTION_MAX_LENGTH}
        rows={3}
        aria-describedby="year-grid-description-hint"
        onChange={(e) => onDescriptionChange(e.target.value)}
      />
      <small id="year-grid-description-hint">
        {t("descriptionHint", {
          length: descriptionText.length,
          max: DESCRIPTION_MAX_LENGTH,
        })}
      </small>
    </div>
  );
};

export default SayItStep;
