import type { ReactNode } from "react";

import { Checkbox, cn } from "../ui";
import { CHECKLIST_COLUMNS } from "./checklistColumns";

interface SetupChecklistRowProps {
  checked: boolean;
  onToggle: () => void;
  name: ReactNode;
  /** Beside the name, or under it on a phone. */
  detail: string;
  /** At the row's end, outside its label, such as an Edit button. */
  action?: ReactNode;
}

/** One thing to tick in a `SetupChecklist`; the whole row ticks it. */
export function SetupChecklistRow(props: SetupChecklistRowProps) {
  return (
    <li className="flex items-center border-b border-border last:border-b-0">
      <label
        className={cn(
          CHECKLIST_COLUMNS,
          "min-h-11 min-w-0 flex-1 cursor-pointer py-2 text-[13px] hover:bg-row-hover",
        )}
      >
        <Checkbox
          checked={props.checked}
          onCheckedChange={props.onToggle}
          className="row-span-2 md:row-span-1"
        />
        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-medium [overflow-wrap:anywhere]">
          {props.name}
        </span>
        <span className="col-start-2 text-muted-foreground md:col-start-3">{props.detail}</span>
      </label>
      {props.action}
    </li>
  );
}
