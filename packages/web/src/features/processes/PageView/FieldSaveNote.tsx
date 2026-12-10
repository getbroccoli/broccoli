import { CircleNotch } from "@phosphor-icons/react";
import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { FieldSave } from "./fieldSave";

type Props = { save: FieldSave; onUndo: () => void };

/** How a field's save as you go stands: a spinner while it saves, "Saved" after, Undo when refused. */
export function FieldSaveNote({ save, onUndo }: Props) {
  return (
    <div
      aria-live="polite"
      className="flex items-center text-xs text-muted-foreground not-empty:mt-1.5"
    >
      {save.status === "saving" && (
        <CircleNotch
          role="img"
          aria-label={t("appPages.field.saving")}
          className="size-3.5 motion-safe:animate-spin"
        />
      )}
      {save.status === "saved" && t("appPages.field.saved")}
      {save.status === "refused" && (
        <Button type="button" variant="link" size="xs" className="px-0" onClick={onUndo}>
          {t("appPages.field.undo")}
        </Button>
      )}
    </div>
  );
}
