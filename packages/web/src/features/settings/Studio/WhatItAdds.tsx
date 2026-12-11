import { Check } from "@phosphor-icons/react";

import { t } from "@/i18n";

import { GroupLabel } from "./GroupLabel";
import { type NoteBlock, noteBlocks } from "./noteBlocks";

type Props = {
  /** The agent's release note: a summary, group labels and checked items. */
  note: string;
};

/** The agent's release note on the version: a summary, then its key pages and tables. */
export function WhatItAdds({ note }: Props) {
  return (
    <div className="mt-2 flex flex-col gap-3 border-t pt-4">
      <GroupLabel>{t("studio.card.adds")}</GroupLabel>
      {runsOf(noteBlocks(note)).map((run, index) => (
        <NoteRun key={index} run={run} />
      ))}
    </div>
  );
}

function NoteRun({ run }: { run: NoteBlock[] }) {
  const [first] = run;
  if (first!.kind === "label") return <GroupLabel>{first!.text}</GroupLabel>;
  if (first!.kind === "text") return <p className="text-sm wrap-anywhere">{first!.text}</p>;
  return (
    <ul className="flex flex-col gap-2 text-sm">
      {run.map((block, index) => (
        <li key={index} className="flex items-start gap-2.5 wrap-anywhere">
          <Check size={16} weight="bold" aria-hidden className="mt-0.5 shrink-0 text-brand" />
          {block.text}
        </li>
      ))}
    </ul>
  );
}

/** Consecutive checks share one list; every other block stands alone. */
function runsOf(blocks: NoteBlock[]): NoteBlock[][] {
  const runs: NoteBlock[][] = [];
  for (const block of blocks) {
    const last = runs.at(-1);
    if (block.kind === "check" && last?.[0]!.kind === "check") last.push(block);
    else runs.push([block]);
  }
  return runs;
}
