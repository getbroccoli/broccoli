import { Markdown } from "../markdown";
import type { TaskDecisionItem } from "./taskActions";

/** What one item says beside its preview: its description and the page that opens it. */
export function TaskItemDetails({ item }: { item: TaskDecisionItem }) {
  if (item.readable === false) return null;
  return (
    <div className="flex flex-col gap-3">
      {item.descriptionMarkdown && (
        <div className="[&_ul]:my-0! [&_ul]:list-none! [&_ul]:pl-0!">
          <Markdown text={item.descriptionMarkdown} />
        </div>
      )}
      {item.openPage && (
        <a
          href={item.openPage.path}
          className="self-start text-sm font-medium underline-offset-2 hover:underline"
        >
          {item.openPage.label}
        </a>
      )}
    </div>
  );
}
