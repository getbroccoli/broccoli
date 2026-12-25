import { t } from "@/i18n";

import type { FieldEditorProps } from "../recordDescription";
import { OptionPicker } from "./OptionPicker";

type Props = FieldEditorProps & {
  /** What an empty field reads as; "None" by default. */
  noneLabel?: string;
  /** The menu item that empties the field; apart from noneLabel so an option named "None" stays distinct. */
  clearLabel?: string;
};

/** An editor that picks one of the field's options, or none; a held value it no longer offers still shows. */
export function OptionsEditor({
  field,
  value,
  invalid,
  describedBy,
  onChange,
  onDone,
  onRevert,
  noneLabel = t("records.field.none"),
  clearLabel = t("records.field.clear"),
}: Props) {
  return (
    <OptionPicker
      label={field.label}
      shown={value ? field.format(value) : noneLabel}
      value={value}
      options={field.options ?? []}
      clearLabel={clearLabel}
      onPick={onChange}
      // Opened by a click on the field; a field shown for its refusal stays shut so the reason shows.
      defaultOpen={!invalid}
      onOpenChange={(open, { reason }) => {
        if (open) return;
        if (reason === "escape-key") onRevert();
        else onDone();
      }}
      aria-invalid={invalid}
      aria-describedby={describedBy}
    />
  );
}
