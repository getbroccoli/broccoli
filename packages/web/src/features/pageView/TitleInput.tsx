import { Button, cn, FieldError, Input } from "@getbroccoli/web-sdk/ui";
import { useId, useRef, useState } from "react";

import { t } from "@/i18n";

import type { FieldSave } from "./fieldSave";
import { FieldSaveNote } from "./FieldSaveNote";

type Props = {
  /** The record's title, which the editor starts from and Escape puts back. */
  value: string;
  /** The most characters the title's field takes. */
  maxLength?: number;
  /** The action's refusal of this value, shown under the title. */
  error?: string;
  /** A viewer who may not update the record reads the title as plain heading text. */
  editable: boolean;
  /** Editing waits while the whole form saves. */
  disabled: boolean;
  /** A save as you go to show under the title, and how to undo its refusal. */
  save?: { state: FieldSave; onUndo: () => void };
  /** Gives the value when the person presses Enter or leaves the title. */
  onChange: (value: string) => void;
};

/** A heading's type, which the control and the editor share so the title keeps its size. */
const TITLE_TYPE = "text-[26px]! leading-tight font-semibold! tracking-tight break-words";

/**
 * A page's title, a record field edited in place: click it, and Enter or leaving it saves while
 * Escape puts the value back. The form that lists the field owns the save and its mode.
 */
export function TitleInput({ value, maxLength, error, editable, disabled, save, onChange }: Props) {
  const [editing, setEditing] = useState(false);
  // The text being typed and the title it began from, which a newer title leaves alone; null shows
  // the title.
  const [typed, setTyped] = useState<{ text: string; from: string } | null>(null);
  // Enter and the blur that follows it are one commit, never two saves.
  const committed = useRef(false);
  const id = useId();
  if (!editable) return <span className={cn(TITLE_TYPE, "block")}>{value}</span>;
  const start = () => {
    committed.current = false;
    setTyped(null);
    setEditing(true);
  };
  const commit = () => {
    if (committed.current) return;
    committed.current = true;
    setEditing(false);
    // Trimmed as the server stores it, since the page's address may hold the title.
    const text = typed?.text.trim();
    // Text typed back to what it was changes nothing, so a newer title stays.
    if (text !== undefined && text !== value && text !== typed?.from) onChange(text);
  };
  return (
    <div className="grid min-w-0 gap-1">
      {editing ? (
        <Input
          autoFocus
          aria-label={t("appPages.title.edit")}
          aria-invalid={error !== undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          value={typed?.text ?? value}
          maxLength={maxLength}
          disabled={disabled}
          onChange={(event) => setTyped({ text: event.target.value, from: typed?.from ?? value })}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") commit();
            if (event.key === "Escape") {
              // Escape goes back to the value without also closing the page.
              event.stopPropagation();
              committed.current = true;
              setEditing(false);
            }
          }}
          className={cn(
            TITLE_TYPE,
            "h-auto! border-0! bg-transparent! px-0! py-0! focus-visible:ring-0!",
          )}
        />
      ) : (
        <Button
          type="button"
          variant="ghost"
          aria-label={t("appPages.title.edit")}
          aria-invalid={error !== undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          disabled={disabled}
          onClick={start}
          className={cn(
            TITLE_TYPE,
            "-mx-2 h-auto! justify-start! self-start px-2! py-0! text-left whitespace-normal!",
          )}
        >
          {value || t("appPages.title.blank")}
        </Button>
      )}
      <FieldError id={`${id}-error`} message={error} />
      {save && <FieldSaveNote save={save.state} onUndo={save.onUndo} />}
    </div>
  );
}
