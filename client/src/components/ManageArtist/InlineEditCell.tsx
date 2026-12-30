import { ArtistButton } from "components/Artist/ArtistButtons";
import { InputEl } from "components/common/Input";
import { SelectEl } from "components/common/Select";
import Tooltip from "components/common/Tooltip";
import React from "react";
import { useTranslation } from "react-i18next";
import { FaCheck, FaInfoCircle, FaTimes } from "react-icons/fa";
import useErrorHandler from "services/useErrorHandler";

const inputWidth = {
  text: "w-[9rem]!",
  date: "w-[7.5rem]!",
  number: "w-[4.5rem]!",
};

type InlineEditCellProps = {
  label: string;
  display: React.ReactNode;
  initialValue: string;
  onSave: (value: string) => Promise<unknown>;
  type?: keyof typeof inputWidth | "select";
  options?: { value: string; label: string }[];
  inputProps?: React.InputHTMLAttributes<HTMLInputElement>;
  hint?: string;
  validate?: (value: string) => string | null;
};

const InlineEditCell: React.FC<InlineEditCellProps> = ({
  label,
  display,
  initialValue,
  onSave,
  type = "text",
  options,
  inputProps,
  hint,
  validate,
}) => {
  const { t } = useTranslation("translation", { keyPrefix: "inlineEdit" });
  const errorHandler = useErrorHandler();
  const id = React.useId();
  const [isEditing, setIsEditing] = React.useState(false);
  const [value, setValue] = React.useState(initialValue);
  const [isSaving, setIsSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const fieldRef = React.useRef<HTMLInputElement & HTMLSelectElement>(null);

  React.useEffect(() => {
    if (isEditing) fieldRef.current?.focus();
  }, [isEditing]);

  const close = () => {
    setIsEditing(false);
    setError(null);
    requestAnimationFrame(() => triggerRef.current?.focus());
  };

  const save = async (next: string) => {
    if (next === initialValue) {
      close();
      return;
    }
    const validationError = validate?.(next) ?? null;
    if (validationError) {
      setError(validationError);
      return;
    }
    setIsSaving(true);
    try {
      await onSave(next);
      close();
    } catch (e) {
      errorHandler(e);
    } finally {
      setIsSaving(false);
    }
  };

  if (!isEditing) {
    return (
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          setValue(initialValue);
          setIsEditing(true);
        }}
        className="max-w-full truncate cursor-pointer rounded px-1 py-0.5 underline decoration-dotted underline-offset-2 hover:bg-(--mi-tint-color)"
        aria-label={t("edit", { field: label })}
      >
        {display}
      </button>
    );
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
    }
  };

  const describedBy =
    [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") ||
    undefined;

  return (
    <form
      className="flex flex-col items-start gap-1 text-left"
      onSubmit={(e) => {
        e.preventDefault();
        save(value);
      }}
    >
      <div className="flex items-center gap-1">
        {type === "select" ? (
          <SelectEl
            ref={fieldRef}
            variant="compact"
            onKeyDown={onKeyDown}
            aria-label={label}
            aria-describedby={describedBy}
            value={value}
            disabled={isSaving}
            onChange={(e) => {
              setValue(e.target.value);
              save(e.target.value);
            }}
          >
            {options?.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </SelectEl>
        ) : (
          <InputEl
            {...inputProps}
            ref={fieldRef}
            type={type}
            onKeyDown={onKeyDown}
            aria-label={label}
            aria-describedby={describedBy}
            aria-invalid={!!error}
            value={value}
            disabled={isSaving}
            onChange={(e) => setValue(e.target.value)}
            className={`${inputWidth[type]} px-2! py-1! text-xs!`}
          />
        )}
        {type !== "select" && (
          <ArtistButton
            type="submit"
            size="compact"
            variant="transparent"
            onlyIcon
            startIcon={<FaCheck />}
            isLoading={isSaving}
            disabled={isSaving}
          >
            {t("save")}
          </ArtistButton>
        )}
        <ArtistButton
          type="button"
          size="compact"
          variant="transparent"
          onlyIcon
          startIcon={<FaTimes />}
          onClick={close}
          disabled={isSaving}
        >
          {t("cancel")}
        </ArtistButton>
        {hint && (
          <>
            <Tooltip hoverText={hint} underline={false} className="flex">
              <FaInfoCircle aria-hidden />
            </Tooltip>
            <span id={`${id}-hint`} className="sr-only">
              {hint}
            </span>
          </>
        )}
      </div>
      {error && (
        <small
          id={`${id}-error`}
          role="alert"
          className="text-(--mi-red-700) whitespace-normal"
        >
          {error}
        </small>
      )}
    </form>
  );
};

export default InlineEditCell;
