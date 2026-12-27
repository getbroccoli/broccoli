import { Input, Label } from "@getbroccoli/web-sdk/ui";
import { useId, useState } from "react";

type Props = {
  label: string;
  labelHidden?: boolean;
  value: number;
  min: number;
  onChange: (value: number) => void;
};

/** A whole number; while the text is not one, the last number stays. */
export function WholeNumberField({ label, labelHidden = false, value, min, onChange }: Props) {
  const id = useId();
  const [text, setText] = useState(String(value));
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
        value={text}
        onChange={(event) => change(event.target.value)}
        onBlur={() => setText(String(value))}
        className="w-20"
      />
    </div>
  );
}
