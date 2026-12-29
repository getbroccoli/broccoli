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
 * One compact toolbar row: the filter field on the left; Group, Sort, Columns and the "…" menu on
 * the right; filter chips on the lines below.
 */
export function TableToolbar({ start, end, menu, className }: Props) {
  const actions = (end || menu) && (
    <div className="ml-auto flex items-center md:gap-0.5">
      {end}
      {menu && <TableMenu>{menu}</TableMenu>}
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
