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
  // The text being typed and the number it began from, which a number a refetch brings leaves alone;
  // null shows the number.
  const [typed, setTyped] = useState<{ text: string; from: number | null } | null>(null);
  const draft = typed?.text ?? numberTextOf(current);
  /** False for a partial entry such as "-", which goes back to the value and saves nothing. */
  const commit = (input: HTMLInputElement) => {
    setTyped(null);
    if (input.validity.badInput) return false;
    const next = numberCommit(draft, current);
    // A number typed back to what it was changes nothing, so a newer one stays.
    if (next !== undefined && next !== typed?.from) onChange(next);
    return true;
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
        onChange={(event) =>
          setTyped({ text: event.target.value, from: typed ? typed.from : current })
        }
        aria-invalid={error !== undefined}
        aria-describedby={describedByOf(id, hint, error)}
        onBlur={(event) => commit(event.currentTarget)}
        onKeyDown={(event) => {
          // In a Dialog, Enter goes on to press its primary action with the committed number.
          if (event.key === "Enter" && !commit(event.currentTarget)) event.preventDefault();
          if (event.key === "Escape" && typed) {
            // Escape first goes back to the value; pressed again, it closes the dialog or page.
            event.stopPropagation();
            setTyped(null);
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
