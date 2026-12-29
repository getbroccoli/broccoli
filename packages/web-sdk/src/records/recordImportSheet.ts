import { createContext, type ReactNode, use } from "react";

/**
 * The app's spreadsheet import into `recordType`, the one a record list opens: `open` shows it, and
 * is undefined while the viewer may not import; draw `sheet` on the screen. `onCreated` hears how
 * many records an import created, once the viewer has seen the rows it left out and its sheet closes.
 */
export type UseRecordImportSheet = (options: {
  recordType: string;
  onCreated?: (created: number) => void;
}) => { open: (() => void) | undefined; sheet: ReactNode };

/** Provides the app's import, so a module's own screen runs the same one. */
export const RecordImportSheetProvider = createContext<UseRecordImportSheet | null>(null);

/** The app's spreadsheet import, for a module's own screen. */
export const useRecordImportSheet: UseRecordImportSheet = (options) => {
  const useAppImport = use(RecordImportSheetProvider);
  if (!useAppImport) throw new Error("A spreadsheet import opens inside the app's import provider");
  return useAppImport(options);
};
