import { Button, cn, FieldError } from "@getbroccoli/web-sdk/ui";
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
const TITLE_TYPE = "text-[26px]! leading-tight font-semibold! tracking-tight wrap-anywhere";

/** The control's and the editor's edges, which match so the title's text stays put on a click. */
const TITLE_BOX = "-mx-2 rounded-lg border px-[7px]! py-0!";

/**
 * A page's title, a record field edited in place at the heading's own width and line breaks: click
 * it, and Enter or leaving it saves while Escape puts the value back. The form that lists the field
 * owns the save and its mode.
 */
export function TitleInput({ value, maxLength, error, editable, disabled, save, onChange }: Props) {
  const [editing, setEditing] = useState(false);
  // Enter and Escape hand focus back to the title; leaving the editor keeps it where it went.
  const [closedByKey, setClosedByKey] = useState(false);
  // The text being typed and the title it began from, which a newer title leaves alone; null shows
  // the title.
  const [typed, setTyped] = useState<{ text: string; from: string } | null>(null);
  // Enter and the blur that follows it are one commit, never two saves.
  const committed = useRef(false);
  const id = useId();
  if (!editable) return <span className={cn(TITLE_TYPE, "block")}>{value}</span>;
  const start = () => {
    committed.current = false;
    setClosedByKey(false);
    setTyped(null);
    setEditing(true);
  };
  const commit = () => {
    if (committed.current) return;
    committed.current = true;
    setEditing(false);
    // A title is one line, trimmed as the server stores it, since the page's address may hold it.
    const text = typed?.text.replaceAll("\n", " ").trim();
    // Text typed back to what it was changes nothing, so a newer title stays.
    if (text !== undefined && text !== value && text !== typed?.from) onChange(text);
  };
  return (
    <div className="grid min-w-0 gap-1">
      {editing ? (
        <textarea
          // Only for a browser without field-sizing, which scrolls a longer title inside them.
          rows={3}
          autoFocus
          enterKeyHint="done"
          aria-label={t("appPages.title.edit")}
          aria-invalid={error !== undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          value={typed?.text ?? value}
          maxLength={maxLength}
          disabled={disabled}
          onChange={(event) => setTyped({ text: event.target.value, from: typed?.from ?? value })}
          // A textarea opens with the caret before its text; typing goes on after it.
          onFocus={({ target }) =>
            target.setSelectionRange(target.value.length, target.value.length)
          }
          onBlur={commit}
          onKeyDown={(event) => {
            // A key that picks an input method's candidate edits the text, not the title.
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Enter") {
              event.preventDefault();
              setClosedByKey(true);
              commit();
            }
            if (event.key === "Escape") {
              // Escape goes back to the value without also closing the page.
              event.stopPropagation();
              committed.current = true;
              setClosedByKey(true);
              setEditing(false);
            }
          }}
          className={cn(
            TITLE_TYPE,
            TITLE_BOX,
            "field-sizing-content w-[calc(100%+1rem)] resize-none border-ring bg-transparent ring-3 ring-ring/50 outline-none aria-invalid:border-destructive aria-invalid:ring-destructive/20 supports-[field-sizing:content]:overflow-hidden",
          )}
        />
      ) : (
        <Button
          type="button"
          variant="ghost"
          autoFocus={closedByKey}
          aria-description={t("appPages.title.edit")}
          aria-invalid={error !== undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          disabled={disabled}
          onClick={start}
          // The Enter that saved, still held down, does not open the editor again.
          onKeyDown={(event) => event.key === "Enter" && event.repeat && event.preventDefault()}
          className={cn(
            TITLE_TYPE,
            TITLE_BOX,
            // The fill tells the focused title from the editor, which has the same ring.
            "h-auto! justify-start! self-start text-left whitespace-normal! focus-visible:bg-muted",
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
