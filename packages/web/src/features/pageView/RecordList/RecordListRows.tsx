import { CaretDown, CaretRight } from "@phosphor-icons/react";
import { isFieldShown } from "@getbroccoli/sdk/customFields";
import {
  Button,
  cn,
  type DataTableGroup,
  type DataTablePager,
  TablePager,
  TableSkeleton,
} from "@getbroccoli/web-sdk/ui";
import type { ReactNode } from "react";

import { t } from "@/i18n";

import { FieldValue } from "../FieldValue";
import { hasValue, type ListField } from "../listField";
import { PickButton } from "./PickButton";
import type { LinkedLabels } from "../useLinkedLabels";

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
  /** The list's toolbar, at the top of the rows' card. */
  toolbar?: ReactNode;
  rows: ListRow[] | undefined;
  /** A grouped list's groups, each under its heading; `rows` is then every open group's rows. */
  groups?: DataTableGroup<ListRow>[];
  fields: ListField[];
  /** The record type's title field, whose value shows the search highlight. */
  titleField?: string | null;
  /** The word search whose matches highlight in the title field. */
  highlight?: string;
  labels: LinkedLabels;
  /** The row's checkbox, before its values. */
  check?: (row: ListRow) => ReactNode;
  pageCheck?: ReactNode;
  pick?: (row: ListRow) => void;
  notice?: ReactNode;
  pager?: DataTablePager;
  /** Shown at the left of the footer, such as the total record count. */
  summary?: ReactNode;
  className?: string;
};

/**
 * A list's rows for a narrow screen, as the table shows them on a wide one: each row its first
 * field, then the others under it with their labels, wrapping; a pick anywhere on the row.
 */
export function RecordListRows({
  toolbar,
  rows,
  groups,
  fields: [first, ...rest],
  titleField,
  highlight,
  labels,
  check,
  pageCheck,
  pick,
  notice,
  pager,
  summary,
  className,
}: Props) {
  const placeholder = notice;
  const showPager = pager && !notice && (pager.hasNextPage || !pager.isFirstPage);
  const showFooter = !notice && Boolean(summary || showPager);
  const value = (field: ListField, row: ListRow) => (
    <FieldValue
      field={field}
      value={row.values[field.name]}
      labels={labels}
      highlight={highlight}
      titleField={titleField}
    />
  );
  // A card has no column to keep, so it leaves out the label of a field without a value.
  const shownRest = (row: ListRow) =>
    rest.filter((field) => hasValue(row.values[field.name]) && isFieldShown(field, row.values));
  const rowItem = (row: ListRow, key: string) => (
    <li key={key} className="relative flex min-h-11 items-start gap-3 px-3 py-2.5">
      {/* Above the row's pick, so a tap on the read-only check picks nothing. */}
      {check && <span className="relative z-10 flex min-h-6 items-center">{check(row)}</span>}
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
        {shownRest(row).length > 0 && (
          <dl className="flex flex-wrap gap-x-4 gap-y-1">
            {shownRest(row).map((field) => (
              <div key={field.name} className="flex min-w-0 items-center gap-1.5">
                <dt className="max-w-40 shrink-0 text-muted-foreground">{field.label}</dt>
                <dd className="min-w-0">{value(field, row)}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </li>
  );
  const groupLoading = (group: DataTableGroup<ListRow>) => (
    <li key={`loading:${group.id}`} className="px-3 py-4">
      <div className="h-3 w-40 animate-pulse rounded bg-muted" />
    </li>
  );
  const groupItems = (group: DataTableGroup<ListRow>) => [
    <li key={`group:${group.id}`} className="bg-muted/30 px-3 py-1.5">
      <GroupToggle group={group} />
    </li>,
    // A row that changes group shows in both until both have read again.
    ...(group.isCollapsed
      ? []
      : (group.rows?.map((row) => rowItem(row, `row:${group.id}:${row.id}`)) ?? [
          groupLoading(group),
        ])),
    !group.isCollapsed && group.more && (
      <li key={`more:${group.id}`} className="px-1.5 py-1">
        <Button
          variant="ghost"
          size="sm"
          disabled={group.more.isLoading}
          onClick={group.more.onShowMore}
          className="text-muted-foreground"
        >
          {group.more.failed
            ? t("processes.list.groupRetry")
            : t("processes.list.showMore", { count: String(group.more.count) })}
        </Button>
      </li>
    ),
  ];
  return (
    <section className={cn("overflow-hidden rounded-xl border border-border bg-card", className)}>
      {toolbar && <div className="border-b border-border px-3 py-2.5">{toolbar}</div>}
      {!rows && !notice && <TableSkeleton columns={1} />}
      {placeholder}
      {!placeholder && pageCheck}
      {rows && !placeholder && (
        <ul className="divide-y divide-border/40 text-sm">
          {groups ? groups.flatMap(groupItems) : rows.map((row) => rowItem(row, row.id))}
        </ul>
      )}
      {showFooter && (
        <div className="flex min-h-11 items-center gap-3 border-t border-border/60 px-4 py-1.5 text-[13px] text-muted-foreground tabular-nums">
          {summary}
          {showPager && <TablePager {...pager} />}
        </div>
      )}
    </section>
  );
}

/** A group's heading on a narrow screen: a button that hides or shows its rows, with their count. */
function GroupToggle({ group }: { group: DataTableGroup<ListRow> }) {
  const Caret = group.isCollapsed ? CaretRight : CaretDown;
  return (
    <button
      type="button"
      aria-expanded={!group.isCollapsed}
      onClick={group.onToggle}
      className="inline-flex min-h-8 items-center gap-1.5 rounded-sm text-xs font-medium outline-hidden focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <Caret size={11} weight="bold" aria-hidden />
      {group.label}
      <span className="text-muted-foreground">· {group.count}</span>
    </button>
  );
}
