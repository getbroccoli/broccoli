import { Checkbox, Label } from "@getbroccoli/web-sdk/ui";

/** A row's boolean field as a labelled checkbox, ticked when true; only a viewer with its access may tick it. */
export function RowCheck({
  checked,
  label,
  disabled,
  onChange,
}: {
  checked: boolean;
  label: string;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    // A 44 px touch target on a phone, and never a row pick: its press stays here.
    <Label
      className="min-h-11 min-w-11 justify-center gap-0 md:min-h-6 md:min-w-6"
      onClick={(event) => event.stopPropagation()}
    >
      <Checkbox
        checked={checked}
        disabled={disabled}
        onCheckedChange={(next: boolean) => next !== checked && onChange(next)}
      />
      <span className="sr-only">{label}</span>
    </Label>
  );
}
