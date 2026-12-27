import { Input, Label } from "@getbroccoli/web-sdk/ui";
import { useId, useState } from "react";

type Props = {
  label: string;
  labelHidden?: boolean;
  value: number;
  min: number;
  onChange: (value: number) => void;
};

/** A whole number; while it is edited and the text is not one, the last number stays. */
export function WholeNumberField({ label, labelHidden = false, value, min, onChange }: Props) {
  const id = useId();
  const [text, setText] = useState<string | null>(null);
  const change = (typed: string) => {
    setText(typed);
    const number = Number(typed);
    if (typed.trim() && Number.isInteger(number) && number >= min) onChange(number);
  };
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id} className={labelHidden ? "sr-only" : undefined}>
        {label}
      </Label>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        step={1}
        value={text ?? value}
        onChange={(event) => change(event.target.value)}
        onBlur={() => setText(null)}
        className="w-20"
      />
    </div>
  );
}
