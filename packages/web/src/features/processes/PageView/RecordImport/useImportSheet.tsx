import { type ReactNode, useState } from "react";

import { type ImportedType, RecordImportSheet } from "./RecordImportSheet";

/** A list's spreadsheet import: what opens it, when the viewer may import, and its open sheet. */
export interface ImportSheet {
  open: (() => void) | undefined;
  sheet: ReactNode;
}

export function useImportSheet(
  type: (ImportedType & { canImport: boolean }) | undefined,
): ImportSheet {
  const [open, setOpen] = useState(false);
  return {
    open: type?.canImport ? () => setOpen(true) : undefined,
    sheet: open && type && <RecordImportSheet type={type} onClose={() => setOpen(false)} />,
  };
}
