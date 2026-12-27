import { Label } from "@getbroccoli/web-sdk/ui";
import { useId } from "react";

import { t } from "@/i18n";

import { SELECT_CLASS } from "./fieldClass";

export type Choice = { value: string; label: string };

type Props = {
  label: string;
  /** Shows the label to screen readers only, for one part of a longer field. */
  labelHidden?: boolean;
  /** A value that is not among the choices shows as nothing chosen. */
  value: string;
  choices: readonly Choice[];
  onChange: (value: string) => void;
};

/** One choice from a short list. */
export function SelectField({ label, labelHidden = false, value, choices, onChange }: Props) {
  const id = useId();
  const isKnown = choices.some((choice) => choice.value === value);
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label htmlFor={id} className={labelHidden ? "sr-only" : undefined}>
        {label}
      </Label>
      <select
        id={id}
        value={isKnown ? value : ""}
        onChange={(event) => onChange(event.target.value)}
        className={SELECT_CLASS}
      >
        {!isKnown && (
          <option value="" disabled>
            {t("processBuilder.choose")}
          </option>
        )}
        {choices.map((choice) => (
          <option key={choice.value} value={choice.value}>
            {choice.label}
          </option>
        ))}
      </select>
    </div>
  );
}
