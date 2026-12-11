import { Button, DatePicker, FieldError } from "@getbroccoli/web-sdk/ui";
import { X } from "@phosphor-icons/react";

import { t } from "@/i18n";

import { describedByOf } from "../describedByOf";
import { FieldLabel } from "../FieldLabel";
import type { ListField } from "../listField";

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

/** A date field: a calendar pick, and a button that empties it. */
export function DateInput({ id, field, value, error, hint, disabled, onChange }: Props) {
  return (
    <div className="grid gap-1.5">
      <FieldLabel htmlFor={id} label={field.label} hint={hint} />
      <div className="flex gap-2">
        <DatePicker
          id={id}
          value={value ?? ""}
          onChange={(next) => onChange(next || null)}
          placeholder={t("records.field.empty")}
          disabled={disabled}
          aria-label={field.label}
          aria-describedby={describedByOf(id, hint, error)}
          aria-invalid={error !== undefined}
        />
        {value && !disabled && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t("processes.form.clearDate", { field: field.label })}
            onClick={() => onChange(null)}
          >
            <X />
          </Button>
        )}
      </div>
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}
