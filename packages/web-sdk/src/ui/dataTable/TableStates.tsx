import type { Icon } from "@phosphor-icons/react";
import type { ReactNode } from "react";

import { Skeleton } from "../skeleton";
import { t } from "../../copy";
import { cn } from "../class-names";

interface TableStateProps {
  icon: Icon;
  title: string;
  detail?: string;
  action?: ReactNode;
  isError?: boolean;
}

/** A centred message in place of the rows: empty, no results, an error. */
export function TableState({
  icon: StateIcon,
  title,
  detail,
  action,
  isError = false,
}: TableStateProps) {
  return (
    <div
      role={isError ? "alert" : "status"}
      className="flex flex-col items-center gap-3 px-6 py-14 text-center"
    >
      <span
        className={cn(
          "flex size-9 items-center justify-center rounded-[10px] bg-muted",
          isError ? "text-destructive" : "text-muted-foreground",
        )}
      >
        <StateIcon size={18} aria-hidden />
      </span>
      <div className="flex w-full max-w-full min-w-0 flex-col gap-1">
        <p className="break-words text-sm font-medium">{title}</p>
        {detail && <p className="break-words text-[12.5px] text-muted-foreground">{detail}</p>}
      </div>
      {action}
    </div>
  );
}

/** Placeholder rows while the first page loads: one bar per column, each column's bar its own width. */
export function TableSkeleton({ columns = 3 }: { columns?: number }) {
  return (
    <div role="status" className="motion-reduce:[&_*]:animate-none">
      <span className="sr-only">{t("table.loading")}</span>
      {Array.from({ length: 8 }, (_, row) => (
        <div
          key={row}
          aria-hidden
          className="flex items-center gap-3 border-b border-border/40 px-3 py-3 last:border-0"
        >
          {Array.from({ length: columns }, (_, column) => (
            <div key={column} className="flex-1">
              <Skeleton className="h-3.5" style={{ width: `${40 + ((column * 17) % 45)}%` }} />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
