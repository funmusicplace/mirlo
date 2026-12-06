import { looksLikeFaircampSite, readFaircampSite } from "./faircampSite";
import { ImportEntry } from "./importEntries";
import { ImportPlan } from "./importPlan";
import { mirloManifest, readMirloExport } from "./mirloExport";

export class EmptyImportError extends Error {}

export const readImportPlan = async (
  files: ImportEntry[]
): Promise<ImportPlan> => {
  const manifest = mirloManifest(files);
  if (manifest) {
    return readMirloExport(manifest, files);
  }
  if (looksLikeFaircampSite(files)) {
    return readFaircampSite(files);
  }
  throw new EmptyImportError("no mirlo.json and no Faircamp manifest");
};
