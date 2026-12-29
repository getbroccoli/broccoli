import { cn } from "@getbroccoli/web-sdk/ui";
import type { ReactNode } from "react";

import { t } from "@/i18n";

import type { ListRow } from "./RecordListRows";
import type { RowPick } from "./rowControls";
import { RowLink } from "./RowLink";

type Props = {
  row: ListRow;
  pick: RowPick;
  children: ReactNode;
  className?: string;
};

/**
 * The first cell of a row people pick, named by the record's title and showing the cell's value: a
 * link when the row has a page, otherwise a button.
 */
export function PickButton({ row, pick, children, className }: Props) {
  const href = pick.addressOf(row);
  const onPick = () => pick.open(row);
  const look = cn(
    "-mx-1 flex min-h-6 w-full min-w-0 cursor-pointer items-center rounded-md px-1 text-left outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50",
    className,
  );
  const content = (
    <>
      <span className="sr-only">
        {t(href ? "processes.list.open" : "processes.list.pick", { title: row.title })}
      </span>
      {children}
    </>
  );
  return href ? (
    <RowLink href={href} onPick={onPick} className={look}>
      {content}
    </RowLink>
  ) : (
    <button type="button" onClick={onPick} className={look}>
      {content}
    </button>
  );
}
