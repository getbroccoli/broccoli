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
  // The text typed; a value a refetch brings replaces it.
  const [typed, setTyped] = useState({ value: current, text: current });
  const draft = typed.value === current ? typed.text : current;
  const restore = () => setTyped({ value: current, text: current });
  const commit = () => {
    if (draft === current) return;
    // The draft now belongs to the value it saves, so the value a save brings back replaces it.
    setTyped({ value: draft, text: draft });
    onChange(draft === "" ? null : draft);
  };
  return (
    <div className="grid gap-1.5">
      <FieldLabel htmlFor={id} label={field.label} hint={hint} />
      <Input
        id={id}
        value={draft}
        disabled={disabled}
        onChange={(event) => setTyped({ value: current, text: event.target.value })}
        aria-invalid={error !== undefined}
        aria-describedby={describedByOf(id, hint, error)}
        onBlur={commit}
        onKeyDown={(event) => {
          // A key that picks an input method's candidate edits the draft, not the field.
          if (event.nativeEvent.isComposing) return;
          // In a Dialog, Enter goes on to press its primary action with the committed text.
          if (event.key === "Enter") commit();
          if (event.key === "Escape") {
            // Escape goes back to the value without also closing the page.
            event.stopPropagation();
            restore();
          }
        }}
      />
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}
