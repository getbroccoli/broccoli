import { FieldError } from "@getbroccoli/web-sdk/ui";

import { OptionPicker } from "@/features/records";
import { t } from "@/i18n";

import { describedByOf } from "../describedByOf";
import { FieldLabel } from "../FieldLabel";
import { type ListField, offeredOptions } from "../listField";
import { ToneLabel } from "../ToneLabel";

type Props = {
  id: string;
  field: ListField;
  value: unknown;
  /** The page action's refusal of this field's value, which it shows and which marks the field invalid. */
  error?: string;
  /** A line under the field's label saying what to put in it. */
  hint?: string;
  disabled: boolean;
  onChange: (value: string | null) => void;
};

/** A choice field: the field's options in a menu, each after a dot in its tone's colour, with one that empties it unless it is required. */
export function ChoiceInput({ id, field, value, error, hint, disabled, onChange }: Props) {
  const current = typeof value === "string" && value !== "" ? value : null;
  const picked = field.options.find((option) => option.id === current);
  // A required choice asks for one; an optional one says it may be left empty.
  const emptyText = t(field.required ? "processes.form.choose" : "processes.form.none");
  return (
    <div className="grid gap-1.5">
      <FieldLabel htmlFor={id} label={field.label} hint={hint} />
      <OptionPicker
        id={id}
        label={field.label}
        shown={
          picked ? <ToneLabel label={picked.label} tone={picked.tone} /> : (current ?? emptyText)
        }
        shownLabel={picked?.label}
        value={current ?? ""}
        options={offeredOptions(field, current).map(({ id: value, label, tone }) => ({
          value,
          label: <ToneLabel label={label} tone={tone} />,
        }))}
        clearLabel={field.required ? undefined : t("processes.form.none")}
        onPick={(next) => onChange(next || null)}
        disabled={disabled}
        aria-invalid={error !== undefined}
        aria-describedby={describedByOf(id, hint, error)}
      />
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}
