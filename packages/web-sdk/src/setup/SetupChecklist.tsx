import type { ReactNode } from "react";

import { cn } from "../ui";
import { CHECKLIST_COLUMNS } from "./checklistColumns";

interface SetupChecklistProps {
  /** Names the list for a screen reader; shown above it too, unless `titleHidden`. */
  title: string;
  titleHidden?: boolean;
  hint?: string;
  /** The heads of the rows' two columns, on a wide screen. */
  columns: readonly [string, string];
  /** Whether the rows have an `action`, which the heads leave room for. */
  hasActions?: boolean;
  /** Below the rows, such as a way to add another. */
  footer?: ReactNode;
  /** `SetupChecklistRow`s. */
  children: ReactNode;
}

/** A list of things to tick in a setup, each with a second text beside its name. */
export function SetupChecklist(props: SetupChecklistProps) {
  const { title, hint, columns } = props;
  return (
    <section
      aria-label={title}
      className="self-start overflow-hidden rounded-xl border border-border shadow-xs"
    >
      {!props.titleHidden && (
        <header className="border-b border-border px-3.5 py-3">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          {hint && <p className="hidden text-[13px] text-muted-foreground md:block">{hint}</p>}
        </header>
      )}
      <div
        aria-hidden
        className={cn(
          CHECKLIST_COLUMNS,
          "hidden h-9 border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase md:grid",
          props.hasActions && "pr-14",
        )}
      >
        <span className="w-4" />
        <span>{columns[0]}</span>
        <span>{columns[1]}</span>
      </div>
      <ul>{props.children}</ul>
      {props.footer && <div className="border-t border-border">{props.footer}</div>}
    </section>
  );
}
