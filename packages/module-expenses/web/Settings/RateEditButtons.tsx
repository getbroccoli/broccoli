import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "../i18n";

type Props = {
  editing: boolean;
  saving: boolean;
  editText: string;
  /** For an Edit whose text alone does not say what it edits, such as one per row. */
  editLabel?: string;
  onEdit: () => void;
  onCancel: () => void;
};

/** Edit, or Cancel and Save while editing; Save submits the form around it. */
export function RateEditButtons({ editing, saving, editText, editLabel, onEdit, onCancel }: Props) {
  if (!editing) {
    return (
      <Button type="button" variant="outline" size="sm" aria-label={editLabel} onClick={onEdit}>
        {editText}
      </Button>
    );
  }
  return (
    <div className="flex justify-end gap-2">
      <Button type="button" variant="outline" size="sm" disabled={saving} onClick={onCancel}>
        {t("settings.expenses.cancel")}
      </Button>
      <Button type="submit" size="sm" disabled={saving}>
        {t("settings.expenses.save")}
      </Button>
    </div>
  );
}
