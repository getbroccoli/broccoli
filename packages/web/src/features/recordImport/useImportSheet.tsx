import { lazy, type ReactNode, Suspense, useState } from "react";

import type { ImportedType } from "./RecordImportSheet";

/** A record type's spreadsheet import: what opens it, when the viewer may import, and its open sheet. */
export interface ImportSheet {
  open: (() => void) | undefined;
  sheet: ReactNode;
}

/** `onCreated` hears how many records an import created, while its sheet may still list problem rows. */
export function useImportSheet(
  type: (ImportedType & { canImport: boolean }) | undefined,
  onCreated?: (created: number) => void,
): ImportSheet {
  const [open, setOpen] = useState(false);
  return {
    open: type?.canImport ? () => setOpen(true) : undefined,
    sheet: open && type && (
      <Suspense>
        <RecordImportSheet type={type} onCreated={onCreated} onClose={() => setOpen(false)} />
      </Suspense>
    ),
  };
}

// The app provides the import to every module's screens, so its first load leaves the sheet out.
const RecordImportSheet = lazy(async () => ({
  default: (await import("./RecordImportSheet")).RecordImportSheet,
}));
