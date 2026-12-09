import { Checkbox, Label } from "@getbroccoli/web-sdk/ui";

import type { ListField } from "../listField";

type Props = {
  id: string;
  field: ListField;
  checked: boolean;
  disabled: boolean;
  onChange: (value: boolean) => void;
};

/** A boolean field: the web SDK checkbox, its label beside it. */
export function BooleanInput({ id, field, checked, disabled, onChange }: Props) {
  return (
    <div className="flex min-h-11 items-center gap-3">
      <Checkbox
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(next: boolean) => next !== checked && onChange(next)}
      />
      <Label htmlFor={id}>{field.label}</Label>
    </div>
  );
}
