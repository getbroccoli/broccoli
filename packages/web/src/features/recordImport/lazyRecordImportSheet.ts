import { lazy } from "react";

/** The import sheet, left out of the app's first load, as the app provides it to every module's screens. */
export const LazyRecordImportSheet = lazy(async () => ({
  default: (await import("./RecordImportSheet")).RecordImportSheet,
}));
