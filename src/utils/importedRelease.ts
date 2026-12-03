import { AppError } from "./error";

const MAX_IMPORT_ORIGIN_LENGTH = 500;

export const importedReleaseData = (importOrigin: unknown) => {
  if (importOrigin === undefined) {
    return undefined;
  }
  if (
    typeof importOrigin !== "string" ||
    importOrigin.length === 0 ||
    importOrigin.length > MAX_IMPORT_ORIGIN_LENGTH
  ) {
    throw new AppError({
      httpCode: 400,
      description: `importOrigin must be a string of at most ${MAX_IMPORT_ORIGIN_LENGTH} characters`,
    });
  }
  return { origin: importOrigin };
};
