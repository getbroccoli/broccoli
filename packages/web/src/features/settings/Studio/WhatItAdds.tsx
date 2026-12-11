import { Check } from "@phosphor-icons/react";

import { t } from "@/i18n";

import { GroupLabel } from "./GroupLabel";
import { type NoteBlock, noteBlocks } from "./noteSections";

type Props = {
  /** The agent's release note: a summary, group labels and checked items. */
  note: string;
};

/** The agent's release note on the version: a summary, then its key pages and tables. */
export function WhatItAdds({ note }: Props) {
  return (
    <div className="mt-2 border-t pt-4">
      <GroupLabel>{t("studio.card.adds")}</GroupLabel>
      <div className="flex flex-col gap-4">
        {sectionsOf(noteBlocks(note)).map((section, index) => (
          <NoteSection key={index} section={section} />
        ))}
      </div>
    </div>
  );
}

function NoteSection({ section }: { section: NoteBlock[] }) {
  const [first, ...rest] = section;
  if (first!.kind === "text") return <p className="text-sm wrap-anywhere">{first!.text}</p>;
  if (first!.kind === "check") return <Checks items={section} />;
  return (
    <div>
      <GroupLabel>{first!.text}</GroupLabel>
      {rest.length > 0 && <Checks items={rest} />}
    </div>
  );
}

function Checks({ items }: { items: NoteBlock[] }) {
  return (
    <ul className="flex flex-col gap-2 text-sm">
      {items.map((item, index) => (
        <li key={index} className="flex items-start gap-2.5 wrap-anywhere">
          <Check size={16} weight="bold" aria-hidden className="mt-0.5 shrink-0 text-brand" />
          {item.text}
        </li>
      ))}
    </ul>
  );
}

/** A label and the checks after it form one section; text stands alone. */
function sectionsOf(blocks: NoteBlock[]): NoteBlock[][] {
  const sections: NoteBlock[][] = [];
  for (const block of blocks) {
    const last = sections.at(-1);
    if (block.kind === "check" && last && last.at(-1)!.kind !== "text") last.push(block);
    else sections.push([block]);
  }
  return sections;
}
