import { useBoundProp } from "@json-render/react";
import { useLayoutEffect, useRef } from "react";

import { t } from "@/i18n";

import type { ListRow } from "./RecordListRows";
import { RowCheck } from "./RowCheck";

/** Checkbox selection shared by a record list's desktop table and its mobile rows. */
export function useRecordListBulk(
  value: unknown,
  path: string | undefined,
  scope: string,
  disabled: boolean,
) {
  const [picked, setPicked] = useBoundProp(value, path);
  const currentScope = useRef(scope);
  useLayoutEffect(() => {
    if (currentScope.current === scope) return;
    currentScope.current = scope;
    setPicked([]);
  }, [scope, setPicked]);
  if (!path) return undefined;
  const selectedIds = new Set<string>(
    Array.isArray(picked) ? picked.filter((id): id is string => typeof id === "string") : [],
  );
  const onChange = (next: ReadonlySet<string>) => setPicked([...next]);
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
