import { companyToday } from "@getbroccoli/web-sdk/terms";
import type { DataTableGroup } from "@getbroccoli/web-sdk/ui";

import type { RecordListRowsQuery } from "@/__generated__/graphql";
import { labelInSentence } from "@/features/records";
import { t } from "@/i18n";
import { groupMoreOf } from "@/lib/listPage";

import { bulkScopeOf } from "../bulkAction";
import { type ListField, textValueOf } from "../listField";
import type { ListRow } from "./RecordListRows";
import { withCreatedBy } from "../usePageRecord";
import type { RecordGroupState, useRecordGroups } from "./useRecordGroups";
import type { useRecordList } from "./useRecordList";

/**
 * What a list shows: one page of rows, or the open groups' rows while it is grouped; the read the
 * list waits on, and how many rows it matches.
 */
export function shownRowsOf(
  {
    query,
    records,
    grouped,
    changeSearch,
    after,
    setAfter,
    readIds,
    viewer,
    total,
  }: ReturnType<typeof useRecordList>,
  recordType: string,
) {
  const connection = records.data?.records;
  const tableGroups = query.group
    ? tableGroupsOf(grouped, query.group, query.folded, (folded) => changeSearch({ folded }))
    : undefined;
  const groupCount = grouped.groups?.reduce((sum, { count }) => sum + count, 0);
  const more = query.group ? false : (connection?.pageInfo.hasNextPage ?? false);
  const rows = tableGroups
    ? tableGroups.flatMap((group) => (group.isCollapsed ? [] : (group.rows ?? [])))
    : connection?.edges.map(rowOf);
  return {
    // A grouped list reads its counts in place of a page of rows.
    listRead: query.group ? grouped : records,
    connection,
    groupCount,
    more,
    // A grouped list counts its groups instead of asking for a list total.
    total: query.group ? undefined : total,
    tableGroups,
    rows,
    pager: !query.group && connection ? pagerOf(connection, after, setAfter) : undefined,
    // What the bulk selection needs: the rows on screen, whether the list matches more, its ids
    // and its membership.
    matching: {
      rows,
      matchesMore: more || after !== null || (groupCount ?? 0) > (rows?.length ?? 0),
      readIds,
      scope: bulkScopeOf({
        recordType,
        filter: query.filter,
        chips: viewer.chipFilters,
        search: query.search,
      }),
    },
  };
}

/**
 * A grouped list's groups for the table. A group shows its loaded rows, also while more of them
 * load; its rows are undefined while its first page loads.
 */
function tableGroupsOf(
  { groups, showMore }: ReturnType<typeof useRecordGroups>,
  field: ListField,
  folded: readonly string[],
  changeFolded: (folded: string[] | undefined) => void,
): DataTableGroup<ListRow>[] | undefined {
  return groups?.map((group) => ({
    id: group.id,
    label: groupLabelOf(group, field),
    count: group.count,
    rows:
      group.rows && (group.rows.rows.length > 0 || !group.rows.loading)
        ? group.rows.rows.map(rowOf)
        : undefined,
    isCollapsed: folded.includes(group.id),
    onToggle: () => changeFolded(toggled(folded, group.id)),
    more: groupMoreOf(group.count, group.rows, () => showMore(group)),
  }));
}

/** A row of the list from a record the list read. */
export function rowOf({
  node,
}: {
  node: RecordListRowsQuery["records"]["edges"][number]["node"];
}): ListRow {
  return {
    id: node.id,
    title: node.title,
    values: withCreatedBy(node),
    canUpdate: node.access?.canUpdate,
    // A value the viewer may not read arrives empty, so its cell would save over it.
    editableFields: node.access?.editableFields.filter(
      (field) => !node.hiddenFields?.includes(field),
    ),
  };
}

/** A group's heading: who or what its value names, or "No holder" for the records without one. */
function groupLabelOf(group: RecordGroupState, field: ListField): string {
  if (group.label !== null) return group.label;
  if (group.value === null) {
    return t("processes.list.groupEmpty", { field: labelInSentence(field.label) });
  }
  const value = typeof group.value === "string" ? group.value : JSON.stringify(group.value);
  return textValueOf(field, value, companyToday());
}

function toggled(ids: readonly string[], id: string): string[] | undefined {
  const next = ids.includes(id) ? ids.filter((each) => each !== id) : [...ids, id];
  return next.length > 0 ? next : undefined;
}

function pagerOf(
  { pageInfo }: { pageInfo: { hasNextPage: boolean; endCursor?: string | null } },
  after: string | null,
  setAfter: (cursor: string | null) => void,
) {
  return {
    hasNextPage: pageInfo.hasNextPage,
    isFirstPage: after === null,
    onNext: pageInfo.endCursor ? () => setAfter(pageInfo.endCursor ?? null) : undefined,
    onFirst: () => setAfter(null),
  };
}
