import { CircleNotch } from "@phosphor-icons/react";
import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

type Props = {
  /** Why the last save was refused, when no field shows it. */
  reason: string | null;
  /** Something changed, so there is something to save. */
  changed: boolean;
  saving: boolean;
  onSave: () => void;
  onCancel: () => void;
};

/** The bottom of a form that saves with a button: a refusal no field shows, then Cancel and Save. */
export function SaveButtons({ reason, changed, saving, onSave, onCancel }: Props) {
  return (
    <div className="grid gap-4">
      {reason && (
        <p
          role="alert"
          className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm"
        >
          {reason}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>
          {t("appPages.form.cancel")}
        </Button>
        <Button type="button" disabled={!changed || saving} onClick={onSave}>
          {saving && <CircleNotch aria-hidden className="motion-safe:animate-spin" />}
          {t("appPages.form.save")}
        </Button>
      </div>
    </div>
  );
}
