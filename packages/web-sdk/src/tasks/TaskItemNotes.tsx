import { Info } from "@phosphor-icons/react";

import type { TaskDecisionItem } from "./taskActions";
import { taskItemTitle } from "./taskItemTitle";

/** One item's title, on a phone, where no list shows it, and its notes. */
export function TaskItemNotes({ item }: { item: TaskDecisionItem }) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-lg font-medium break-words md:hidden">{taskItemTitle(item)}</h3>
      {(item.notes ?? []).map((note) => (
        <p
          key={note}
          className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
        >
          <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0">{note}</span>
        </p>
      ))}
    </div>
  );
}
