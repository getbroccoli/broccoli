import { Checkbox, FieldError } from "@getbroccoli/web-sdk/ui";

import { describedByOf } from "../describedByOf";
import { FieldLabel } from "../FieldLabel";
import type { ListField } from "../listField";

type Props = {
  id: string;
  field: ListField;
  checked: boolean;
  /** The page action's refusal of this field's value, which it shows and which marks the field invalid. */
  error?: string;
  /** A line under the field's label saying what to put in it. */
  hint?: string;
  disabled: boolean;
  onChange: (value: boolean) => void;
};

/** A boolean field: the web SDK checkbox, its label beside it. */
export function BooleanInput({ id, field, checked, error, hint, disabled, onChange }: Props) {
  return (
    <div className="grid gap-1.5">
      <div className="flex min-h-11 items-center gap-3">
        <Checkbox
          id={id}
          checked={checked}
          disabled={disabled}
          onCheckedChange={(next: boolean) => next !== checked && onChange(next)}
          aria-invalid={error !== undefined}
          aria-describedby={describedByOf(id, hint, error)}
        />
        <FieldLabel htmlFor={id} label={field.label} hint={hint} />
      </div>
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}
