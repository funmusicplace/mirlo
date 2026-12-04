import Button from "components/common/Button";
import { InputEl } from "components/common/Input";
import React from "react";
import { useTranslation } from "react-i18next";

const PROMPTS = ["prompt1", "prompt2", "prompt3"];

const SayItStep: React.FC<{
  year: number;
  headline: string;
  onChange: (headline: string) => void;
}> = ({ year, headline, onChange }) => {
  const { t } = useTranslation("translation", { keyPrefix: "yearGrid" });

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
    </div>
  );
};

export default SayItStep;
