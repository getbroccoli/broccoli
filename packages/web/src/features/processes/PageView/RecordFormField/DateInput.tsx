import { companyToday } from "@getbroccoli/web-sdk/terms";
import { DatePicker, FieldError } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { describedByOf } from "../describedByOf";
import { FieldLabel } from "../FieldLabel";
import { type ListField, textValueOf } from "../listField";

type Props = {
  id: string;
  field: ListField;
  value: string | null;
  /** The page action's refusal of this field's value, which it shows and which marks the field invalid. */
  error?: string;
  /** A line under the field's label saying what to put in it. */
  hint?: string;
  disabled: boolean;
  onChange: (value: string | null) => void;
};

/** A date field: the day picked in its calendar, which also empties it; the field shows the value as the rest of the app does. */
export function DateInput({ id, field, value, error, hint, disabled, onChange }: Props) {
  const today = companyToday();
  return (
    <div className="grid gap-1.5">
      <FieldLabel htmlFor={id} label={field.label} hint={hint} />
      <DatePicker
        id={id}
        value={value ?? ""}
        onChange={(next) => onChange(next || null)}
        placeholder={t("records.field.empty")}
        disabled={disabled}
        format={(date) => textValueOf(field, date, today)}
        clearLabel={t("processes.form.clearDate", { field: field.label })}
        aria-label={field.label}
        aria-describedby={describedByOf(id, hint, error)}
        aria-invalid={error !== undefined}
      />
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}
