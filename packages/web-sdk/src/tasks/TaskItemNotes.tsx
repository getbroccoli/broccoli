import { Notice } from "../ui";
import type { TaskDecisionItem } from "./taskActions";
import { taskItemTitle } from "./taskItemTitle";

/** One item's title, on a phone, where no list shows it, and its notes. */
export function TaskItemNotes({ item }: { item: TaskDecisionItem }) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-lg font-medium break-words md:hidden">{taskItemTitle(item)}</h3>
      {(item.notes ?? []).map((note) => (
        // Not announced: the notes change each time the approver opens another item.
        <Notice key={note} role={undefined}>
          {note}
        </Notice>
      ))}
    </div>
  );
}
