import type { ReactNode } from "react";

import { cn } from "../../ui";

type Props = {
  headers: readonly string[];
  /** The positions of the columns that line up on the right. */
  rightAligned?: ReadonlySet<number>;
  className?: string;
  /** The rows, as `<tr>`. */
  children: ReactNode;
};

/** A small bordered table that scrolls sideways when its columns do not fit. */
export function FramedTable({ headers, rightAligned, className, children }: Props) {
  return (
    <div
      className={cn(
        "subtle-scrollbar shrink-0 overflow-x-auto rounded-xl border border-border",
        className,
      )}
    >
      <table className="w-full text-left text-[13px] [&_td]:px-3 [&_td]:py-2">
        <thead className="bg-muted/50 text-xs text-muted-foreground">
          <tr>
            {headers.map((header, column) => (
              <th
                key={column}
                scope="col"
                className={cn(
                  "h-8 px-3 font-medium whitespace-nowrap",
                  rightAligned?.has(column) && "text-right",
                )}
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border border-t border-border">{children}</tbody>
      </table>
    </div>
  );
}
