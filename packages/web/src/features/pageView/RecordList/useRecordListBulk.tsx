import { useEffectEvent, useLayoutEffect, useRef } from "react";

import { t } from "@/i18n";
import { useSelectAll } from "@/lib/listPage";

import type { ListRow } from "./RecordListRows";
import { RowCheck } from "./RowCheck";

/** The rows ticked in a list, and whether a row can be; every row can without `canSelect`. */
export type RowSelection = {
  /** The ticked rows' ids; anything else, such as a page state not set yet, is none. */
  picked: unknown;
  onChange: (ids: string[]) => void;
  canSelect?: (row: ListRow) => boolean;
};

/**
 * Checkbox selection shared by a record list's desktop table and its mobile rows, with "Select all
 * N" once every row on screen is selected and the list matches more. A list whose rows can't all be
 * ticked offers no "Select all", as only the rows on screen are known.
 */
export function useRecordListBulk(
  selection: RowSelection | undefined,
  disabled: boolean,
  matching: Matching,
) {
  const { scope } = matching;
  const { picked, canSelect } = selection ?? {};
  const currentScope = useRef(scope);
  const clearPicked = useEffectEvent(() => selection?.onChange([]));
  useLayoutEffect(() => {
    if (currentScope.current === scope) return;
    currentScope.current = scope;
    clearPicked();
  }, [scope]);
  const selectedIds = new Set<string>(
    Array.isArray(picked) ? picked.filter((id): id is string => typeof id === "string") : [],
  );
  const onChange = (next: ReadonlySet<string>) => selection?.onChange([...next]);
  const selectAll = useRowsSelectAll(
    matching,
    !selection || Boolean(canSelect) || disabled,
    selectedIds,
    onChange,
  );
  if (!selection) return undefined;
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
    canSelect,
    toggle,
    selectAll,
    rowLabel: (row: ListRow) => row.title,
    clear: () => {
      if (currentScope.current === scope) selection.onChange([]);
    },
    check: (row: ListRow) =>
      canSelect && !canSelect(row) ? (
        // Keeps the row in line with those that can be ticked.
        <span className="min-w-11" />
      ) : (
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
