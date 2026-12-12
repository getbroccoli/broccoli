import { cn, type DataTablePager, TablePager, TableSkeleton } from "@getbroccoli/web-sdk/ui";
import type { ReactNode } from "react";

import { FieldValue } from "./FieldValue";
import type { ListField } from "./listField";
import { PickButton } from "./PickButton";
import type { LinkedLabels } from "./useLinkedLabels";

export type ListRow = {
  id: string;
  title: string;
  values: Record<string, unknown>;
  /** Whether the viewer may update the record, read only when the list's rows can be ticked. */
  canUpdate?: boolean;
  /** The fields the viewer may change, read only when the list saves its cells. */
  editableFields?: readonly string[];
};

type Props = {
  rows: ListRow[] | undefined;
  fields: ListField[];
  labels: LinkedLabels;
  /** The row's checkbox, before its values. */
  check?: (row: ListRow) => ReactNode;
  pageCheck?: ReactNode;
  pick?: (row: ListRow) => void;
  notice?: ReactNode;
  isLoading: boolean;
  pager?: DataTablePager;
  className?: string;
};

/**
 * A list's rows for a narrow screen, as the table shows them on a wide one: each row its first
 * field, then the others under it with their labels, wrapping; a pick anywhere on the row.
 */
export function RecordListRows({
  rows,
  fields: [first, ...rest],
  labels,
  check,
  pageCheck,
  pick,
  notice,
  isLoading,
  pager,
  className,
}: Props) {
  const placeholder = notice;
  const showPager = pager && !notice && (pager.hasNextPage || !pager.isFirstPage);
  const value = (field: ListField, row: ListRow) => (
    <FieldValue field={field} value={row.values[field.name]} labels={labels} />
  );
  return (
    <section className={cn("overflow-hidden rounded-xl border border-border bg-card", className)}>
      {!rows && !notice && <TableSkeleton columns={1} />}
      {placeholder}
      {!placeholder && pageCheck}
      {rows && !placeholder && (
        <ul
          aria-busy={isLoading}
          className={cn("divide-y divide-border/40 text-sm", isLoading && "opacity-60")}
        >
          {rows.map((row) => (
            <li key={row.id} className="relative flex min-h-11 items-start gap-3 px-3 py-2.5">
              {/* Above the row's pick, so a tap on the read-only check picks nothing. */}
              {check && (
                <span className="relative z-10 flex min-h-6 items-center">{check(row)}</span>
              )}
              <div className="grid min-w-0 flex-1 gap-1 wrap-anywhere">
                {first &&
                  (pick ? (
                    // The button stretches over the row, so a tap anywhere on it picks the row.
                    <PickButton
                      title={row.title}
                      onPick={() => pick(row)}
                      className="font-medium after:absolute after:inset-0"
                    >
                      {value(first, row)}
                    </PickButton>
                  ) : (
                    <div className="min-h-6 min-w-0 font-medium">{value(first, row)}</div>
                  ))}
                {rest.length > 0 && (
                  <dl className="flex flex-wrap gap-x-4 gap-y-1">
                    {rest.map((field) => (
                      <div key={field.name} className="flex min-w-0 items-center gap-1.5">
                        <dt className="text-muted-foreground">{field.label}</dt>
                        <dd className="min-w-0">{value(field, row)}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {showPager && (
        <div className="flex min-h-11 items-center border-t border-border/60 px-4 py-1.5">
          <TablePager {...pager} />
        </div>
      )}
    </section>
  );
}
