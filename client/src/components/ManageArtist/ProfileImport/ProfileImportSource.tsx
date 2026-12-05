import Button from "components/common/Button";
import React from "react";
import { useTranslation } from "react-i18next";
import {
  entriesFromFolder,
  entriesFromZip,
  ImportEntry,
} from "utils/profileImport/importEntries";
import { ImportPlan } from "utils/profileImport/importPlan";
import { UnsupportedExportError } from "utils/profileImport/mirloExport";
import {
  EmptyImportError,
  readImportPlan,
} from "utils/profileImport/readImportPlan";

const readErrorKey = (e: unknown) => {
  if (e instanceof EmptyImportError) {
    return "nothingFound";
  }
  if (e instanceof UnsupportedExportError) {
    return "unsupportedVersion";
  }
  return "readFailed";
};

const ProfileImportSource: React.FC<{
  onPlan: (plan: ImportPlan) => void;
  focusOnMount: boolean;
}> = ({ onPlan, focusOnMount }) => {
  const { t } = useTranslation("translation", { keyPrefix: "profileImport" });
  const [isReading, setIsReading] = React.useState(false);
  const [error, setError] = React.useState<string>();
  const archiveInput = React.useRef<HTMLInputElement>(null);
  const folderInput = React.useRef<HTMLInputElement | null>(null);
  const focusLabel = React.useCallback(
    (element: HTMLElement | null) => {
      if (focusOnMount) {
        element?.focus();
      }
    },
    [focusOnMount]
  );

  const read = async (load: () => Promise<ImportEntry[]>) => {
    if (isReading) {
      return;
    }
    setIsReading(true);
    setError(undefined);
    try {
      onPlan(await readImportPlan(await load()));
    } catch (e) {
      console.error(e);
      setError(t(readErrorKey(e)));
    } finally {
      setIsReading(false);
    }
  };

  const onArchive = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) {
      read(() => entriesFromZip(file));
    }
  };

  const onFolder = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length > 0) {
      read(async () => entriesFromFolder(files));
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <p id="hint-import-files" ref={focusLabel} tabIndex={-1}>
        {t("chooseFiles")}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          isLoading={isReading}
          aria-disabled={isReading}
          onClick={() => !isReading && archiveInput.current?.click()}
          aria-describedby="hint-import-files"
        >
          {t("chooseArchive")}
        </Button>
        <Button
          type="button"
          variant="outlined"
          aria-disabled={isReading}
          onClick={() => !isReading && folderInput.current?.click()}
          aria-describedby="hint-import-files"
        >
          {t("chooseFolder")}
        </Button>
      </div>
      <input
        ref={archiveInput}
        id="input-import-archive"
        type="file"
        accept=".zip,application/zip"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={onArchive}
      />
      <input
        ref={(element) => {
          folderInput.current = element;
          element?.setAttribute("webkitdirectory", "");
        }}
        id="input-import-folder"
        type="file"
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={onFolder}
      />

      <p role="status" className="empty:sr-only">
        {isReading ? t("reading") : ""}
      </p>
      <p role="alert" className="empty:sr-only">
        {error}
      </p>
    </div>
  );
};

export default ProfileImportSource;
