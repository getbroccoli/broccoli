import { FieldError, Input } from "@getbroccoli/web-sdk/ui";
import { useState } from "react";

import { describedByOf } from "../describedByOf";
import { FieldLabel } from "../FieldLabel";
import type { ListField } from "../listField";
import { numberCommit } from "./recordFormFieldValues";

type Props = {
  id: string;
  field: ListField;
  value: unknown;
  /** The page action's refusal of this field's value, which it shows and which marks the field invalid. */
  error?: string;
  /** A line under the field's label saying what to put in it. */
  hint?: string;
  disabled: boolean;
  onChange: (value: number | null) => void;
};

/** A number field: typed text that commits on blur or Enter, and goes back to the value on Escape. */
export function NumberInput({ id, field, value, error, hint, disabled, onChange }: Props) {
  const current = numberOf(value);
  // The text typed for a number; a number a refetch brings replaces it.
  const [typed, setTyped] = useState({ value: current, text: numberTextOf(current) });
  const draft = typed.value === current ? typed.text : numberTextOf(current);
  const commit = (input: HTMLInputElement) => {
    // A partial entry such as "-" reports no value at all: it goes back to the value and saves nothing.
    if (input.validity.badInput) {
      setTyped({ value: current, text: numberTextOf(current) });
      return;
    }
    const next = numberCommit(draft, current);
    if (next === undefined) setTyped({ value: current, text: numberTextOf(current) });
    else onChange(next);
  };
  return (
    <div className="grid gap-1.5">
      <FieldLabel htmlFor={id} label={field.label} hint={hint} />
      <Input
        id={id}
        type="number"
        inputMode="decimal"
        value={draft}
        disabled={disabled}
        onChange={(event) => setTyped({ value: current, text: event.target.value })}
        aria-invalid={error !== undefined}
        aria-describedby={describedByOf(id, hint, error)}
        onBlur={(event) => commit(event.currentTarget)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit(event.currentTarget);
          }
          if (event.key === "Escape") {
            // Escape goes back to the value without also closing the page.
            event.stopPropagation();
            setTyped({ value: current, text: numberTextOf(current) });
          }
        }}
      />
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}

/** A field's value as a number, null when it holds none. */
function numberOf(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }
  return null;
}

/** A number as its input text, or empty for none. */
function numberTextOf(value: number | null): string {
  return value === null ? "" : String(value);
}
