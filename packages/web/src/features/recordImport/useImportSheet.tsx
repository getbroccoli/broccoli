import { type ReactNode, Suspense, useState } from "react";

import { LazyRecordImportSheet } from "./lazyRecordImportSheet";
import type { ImportedType } from "./RecordImportSheet";

/** A record type's spreadsheet import: what opens it, when the viewer may import, and its open sheet. */
export interface ImportSheet {
  open: (() => void) | undefined;
  sheet: ReactNode;
}

/** `onCreated` hears how many records an import created, once its sheet closes. */
export function useImportSheet(
  type: (ImportedType & { canImport: boolean }) | undefined,
  onCreated?: (created: number) => void,
): ImportSheet {
  const [open, setOpen] = useState(false);
  return {
    open: type?.canImport ? () => setOpen(true) : undefined,
    sheet: open && type && (
      <Suspense>
        <LazyRecordImportSheet
          type={type}
          onClose={(created) => {
            setOpen(false);
            if (created > 0) onCreated?.(created);
          }}
        />
      </Suspense>
    ),
  };
}
