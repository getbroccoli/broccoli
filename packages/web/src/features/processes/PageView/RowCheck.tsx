import { Checkbox } from "@broccoli/web-sdk/ui";

/** A row's boolean field as a checkbox, ticked when true; read-only for now. */
export function RowCheck({ checked, label }: { checked: boolean; label: string }) {
  return <Checkbox checked={checked} disabled aria-label={label} />;
}
