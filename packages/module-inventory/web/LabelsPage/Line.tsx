import { Checkbox, Label } from "@getbroccoli/web-sdk/ui";

type Props = {
  checked: boolean;
  onChange: (shown: boolean) => void;
  label: string;
};

/** One labelled checkbox on the labels sheet. */
export function Line({ checked, onChange, label }: Props) {
  return (
    <Label className="font-normal">
      <Checkbox checked={checked} onCheckedChange={(value) => onChange(value === true)} />
      {label}
    </Label>
  );
}
