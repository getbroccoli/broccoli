import { Checkbox, FieldError, Label } from "@getbroccoli/web-sdk/ui";

import type { ListField } from "../listField";

type Props = {
  id: string;
  field: ListField;
  checked: boolean;
  /** The page action's refusal of this field's value, which it shows and which marks the field invalid. */
  error?: string;
  disabled: boolean;
  onChange: (value: boolean) => void;
};

/** A boolean field: the web SDK checkbox, its label beside it. */
export function BooleanInput({ id, field, checked, error, disabled, onChange }: Props) {
  return (
    <div className="grid gap-1.5">
      <div className="flex min-h-11 items-center gap-3">
        <Checkbox
          id={id}
          checked={checked}
          disabled={disabled}
          onCheckedChange={(next: boolean) => next !== checked && onChange(next)}
          aria-invalid={error !== undefined}
          aria-describedby={error ? `${id}-error` : undefined}
        />
        <Label htmlFor={id}>{field.label}</Label>
      </div>
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}
