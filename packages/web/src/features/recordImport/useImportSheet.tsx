import { type ReactNode, Suspense, useState } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";

import { countText } from "./countText";
import { LazyRecordImportSheet } from "./lazyRecordImportSheet";
import type { ImportedType } from "./RecordImportSheet";

/** A record type's spreadsheet import: what opens it, when the viewer may import, and its open sheet. */
export interface ImportSheet {
  open: (() => void) | undefined;
  sheet: ReactNode;
}

/** `onCreated` hears how many records an import created, once its sheet closes; a toast says it otherwise. */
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
            // Gone first, so focus is back on the page before `onCreated` shows another one.
            flushSync(() => setOpen(false));
            if (created === 0) return;
            if (onCreated) return onCreated(created);
            toast.success(
              countText(created, "records.import.created", {
                label: type.label.toLowerCase(),
                labelPlural: type.labelPlural.toLowerCase(),
              }),
            );
          }}
        />
      </Suspense>
    ),
  };
}
