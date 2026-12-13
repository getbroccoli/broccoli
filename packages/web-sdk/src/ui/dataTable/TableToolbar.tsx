import type { ReactNode } from "react";

import { cn } from "../class-names";

import { TableMenu } from "./TableMenu";

type Props = {
  /**
   * The left side of the toolbar. A function instead of a node takes the toolbar's actions, so it
   * places them itself, such as on the row its filter chips take.
   */
  start?: ReactNode | ((actions: ReactNode) => ReactNode);
  end?: ReactNode;
  /** The "…" menu's items; no menu without them. */
  menu?: ReactNode;
  className?: string;
};

/**
 * One compact toolbar row: views and the filter field on the left; Sort, Columns, the caller's
 * own buttons, a divider and the "…" menu on the right; filter chips as the only second line.
 */
export function TableToolbar({ start, end, menu, className }: Props) {
  const actions = (end || menu) && (
    <div className="ml-auto flex items-center gap-0.5">
      {end}
      {menu && (
        <>
          <span aria-hidden className="mx-1 h-5 w-px bg-border" />
          <TableMenu>{menu}</TableMenu>
        </>
      )}
    </div>
  );
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      {typeof start === "function" ? (
        start(actions)
      ) : (
        <>
          {start}
          {actions}
        </>
      )}
    </div>
  );
}
