import { CaretDown, CaretRight, Check } from "@phosphor-icons/react";
import { useId, useState } from "react";

import { t } from "@/i18n";

import { GroupLabel } from "./GroupLabel";
import { type NoteSection, noteSections } from "./noteSections";

type Props = {
  /** The agent's release note: a summary, then labelled lists. */
  note: string;
  noteSince?: string | null;
};

/**
 * The agent's release note on the version: its summary, then its key pages and tables folded under
 * one button. A note without a summary shows its lists open.
 */
export function WhatItAdds({ note, noteSince }: Props) {
  const [open, setOpen] = useState(false);
  const foldId = useId();
  const sections = noteSections(note);
  const texts = sections.filter((section) => section.kind === "text");
  const lists = sections.filter((section) => section.kind === "list");
  const folds = texts.length > 0 && lists.length > 0;
  return (
    <div className="mt-2 border-t pt-4">
      <GroupLabel>
        {noteSince ? t("studio.card.newSince", { version: noteSince }) : t("studio.card.adds")}
      </GroupLabel>
      <div className="flex flex-col gap-4">
        {texts.map((section, index) => (
          <p key={index} className="text-sm wrap-anywhere">
            {section.text}
          </p>
        ))}
        {folds && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={foldId}
            onClick={() => setOpen(!open)}
            className="flex items-center gap-1 self-start text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            {t("studio.card.pagesAndTables")}
            {open ? <CaretDown size={14} aria-hidden /> : <CaretRight size={14} aria-hidden />}
          </button>
        )}
        {(!folds || open) && (
          <div id={foldId} className="flex flex-col gap-4">
            {lists.map((section, index) => (
              <NoteList key={index} section={section} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function NoteList({ section }: { section: Extract<NoteSection, { kind: "list" }> }) {
  return (
    <div>
      {section.label && <GroupLabel>{section.label}</GroupLabel>}
      <ul className="flex flex-col gap-2 text-sm">
        {section.items.map((item, index) => (
          <li key={index} className="flex items-start gap-2.5 wrap-anywhere">
            <Check size={16} weight="bold" aria-hidden className="mt-0.5 shrink-0 text-brand" />
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}
