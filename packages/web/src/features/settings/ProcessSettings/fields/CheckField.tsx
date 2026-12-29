import { Checkbox, Label } from "@getbroccoli/web-sdk/ui";

type Props = {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
};

export function CheckField({ label, checked, onChange }: Props) {
  return (
    <Label className="flex items-center gap-2 py-1 text-sm font-normal in-[fieldset:disabled]:opacity-50">
      <Checkbox checked={checked} onCheckedChange={(next) => onChange(next === true)} />
      {label}
    </Label>
  );
}
