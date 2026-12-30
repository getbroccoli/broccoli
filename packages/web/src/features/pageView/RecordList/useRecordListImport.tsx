import { UploadSimple } from "@phosphor-icons/react";
import { Button } from "@getbroccoli/web-sdk/ui";
import type { ReactNode } from "react";

import { useImportSheet } from "@/features/recordImport";
import { t } from "@/i18n";

import type { ListRecordType } from "../listField";

/**
 * A list's import for a viewer who may use it. It opens from the "…" menu, or with `asButton` from
 * a button beside the list's own `actions`.
 */
export function useRecordListImport(
  type: ListRecordType | undefined,
  asButton: boolean | undefined,
  actions: ReactNode,
) {
  const { sheet, open } = useImportSheet(type);
  if (!asButton || !open) return { sheet, onImport: open, actions };
  return {
    sheet,
    onImport: undefined,
    actions: (
      <>
        {actions}
        <Button size="lg" className="w-fit sm:px-4" onClick={open}>
          <UploadSimple aria-hidden />
          {t("records.import.button")}
        </Button>
      </>
    ),
  };
}
