import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { FieldSave } from "./fieldSave";

type Props = { save: FieldSave; onUndo: () => void };

/** Undo under a field whose save as you go was refused; nothing while it saves or once saved. */
export function FieldSaveNote({ save, onUndo }: Props) {
  return (
    <div
      aria-live="polite"
      className="flex items-center text-xs text-muted-foreground not-empty:mt-1.5"
    >
      {save.status === "refused" && (
        <Button type="button" variant="link" size="xs" className="px-0" onClick={onUndo}>
          {t("appPages.field.undo")}
        </Button>
      )}
    </div>
  );
}
