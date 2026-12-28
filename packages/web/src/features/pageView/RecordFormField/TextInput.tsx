import { FieldError, Input } from "@getbroccoli/web-sdk/ui";
import { useState } from "react";

import { describedByOf } from "../describedByOf";
import { FieldLabel } from "../FieldLabel";
import type { ListField } from "../listField";

type Props = {
  id: string;
  field: ListField;
  value: unknown;
  /** The page action's refusal of this field's value, which it shows and which marks the field invalid. */
  error?: string;
  /** A line under the field's label saying what to put in it. */
  hint?: string;
  disabled: boolean;
  onChange: (value: string | null) => void;
};

/** A text field: typed text that commits on blur or Enter, empty as none, and goes back to the value on Escape. */
export function TextInput({ id, field, value, error, hint, disabled, onChange }: Props) {
  const current = typeof value === "string" ? value : "";
  // The text being typed and the value it began from, which a value a refetch brings leaves alone;
  // null shows the value.
  const [typed, setTyped] = useState<{ text: string; from: string } | null>(null);
  const draft = typed?.text ?? current;
  const commit = () => {
    setTyped(null);
    // Text typed back to what it was changes nothing, so a newer value stays.
    if (draft !== current && draft !== typed?.from) onChange(draft === "" ? null : draft);
  };
  return (
    <div className="grid gap-1.5">
      <FieldLabel htmlFor={id} label={field.label} hint={hint} />
      <Input
        id={id}
        value={draft}
        maxLength={field.maxLength ?? undefined}
        disabled={disabled}
        onChange={(event) => setTyped({ text: event.target.value, from: typed?.from ?? current })}
        aria-invalid={error !== undefined}
        aria-describedby={describedByOf(id, hint, error)}
        onBlur={commit}
        onKeyDown={(event) => {
          // A key that picks an input method's candidate edits the draft, not the field.
          if (event.nativeEvent.isComposing) return;
          // In a Dialog, Enter goes on to press its primary action with the committed text.
          if (event.key === "Enter") commit();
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
