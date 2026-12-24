import { useBoundProp } from "@json-render/react";
import { useLayoutEffect, useRef } from "react";

import { t } from "@/i18n";
import { useSelectAll } from "@/lib/listPage";

import type { ListRow } from "./RecordListRows";
import { RowCheck } from "./RowCheck";

/**
 * Checkbox selection shared by a record list's desktop table and its mobile rows, with "Select all
 * N" once every row on screen is selected and the list matches more.
 */
export function useRecordListBulk(
  value: unknown,
  path: string | undefined,
  disabled: boolean,
  matching: Matching,
) {
  const { scope } = matching;
  const [picked, setPicked] = useBoundProp(value, path);
  const currentScope = useRef(scope);
  useLayoutEffect(() => {
    if (currentScope.current === scope) return;
    currentScope.current = scope;
    setPicked([]);
  }, [scope, setPicked]);
  const selectedIds = new Set<string>(
    Array.isArray(picked) ? picked.filter((id): id is string => typeof id === "string") : [],
  );
  const onChange = (next: ReadonlySet<string>) => setPicked([...next]);
  const selectAll = useRowsSelectAll(matching, !path || disabled, selectedIds, onChange);
  if (!path) return undefined;
  const toggle = (ids: string[], checked: boolean) => {
    const next = new Set(selectedIds);
    for (const id of ids) {
      if (checked) next.add(id);
      else next.delete(id);
    }
    onChange(next);
  };
  return {
    selectedIds,
    disabled,
    onChange,
    toggle,
    selectAll,
    rowLabel: (row: ListRow) => row.title,
    clear: () => {
      if (currentScope.current === scope) setPicked([]);
    },
    check: (row: ListRow) => (
      <RowCheck
        checked={selectedIds.has(row.id)}
        disabled={disabled}
        label={t("processes.list.selectRow", { title: row.title })}
        onChange={(checked) => toggle([row.id], checked)}
      />
    ),
  };
}

/** The rows on screen, whether the list matches more, and a reader of the ids of all it matches. */
type Matching = {
  rows: readonly ListRow[] | undefined;
  matchesMore: boolean;
  readIds: (limit: number) => Promise<string[]>;
  /** The list's membership: a change clears the selection. */
  scope: string;
};

function useRowsSelectAll(
  { rows, matchesMore, readIds }: Matching,
  disabled: boolean,
  selectedIds: ReadonlySet<string>,
  select: (ids: ReadonlySet<string>) => void,
) {
  const pageSelected = Boolean(rows?.length) && !!rows?.every(({ id }) => selectedIds.has(id));
  return useSelectAll({
    offered: !disabled && matchesMore && pageSelected,
    readIds,
    selectedIds,
    select,
  });
}
