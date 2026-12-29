import type { FilterChip, FilterFieldOption } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

/** How reading a record's name ended; undefined while it has not. */
export type RecordNameRead = "answered" | "failed" | undefined;

/** The ids of the records a link field's chips pick. */
export function pickedRecordIdsOf(chips: readonly FilterChip[], field: string): string[] {
  const picked = chips.filter(
    (chip) => chip.field === field && (chip.operator === "isAnyOf" || chip.operator === "notAnyOf"),
  );
  const ids = picked.flatMap(({ value }) => (Array.isArray(value) ? (value as unknown[]) : []));
  return [...new Set(ids.filter((id) => typeof id === "string"))];
}

/** The picked records as options. One the server does not return is none, so its chip says so. */
export function pickedRecordOptions(
  ids: readonly string[],
  titleOf: (id: string) => string | null,
  readOf: (id: string) => RecordNameRead,
): FilterFieldOption[] {
  return ids.flatMap((id) => {
    const title = titleOf(id);
    if (title !== null) return [{ id, label: title }];
    const read = readOf(id);
    if (read === "answered") return [];
    return read === "failed"
      ? [{ id, label: t("processes.list.nameFailed") }]
      : [{ id, label: t("processes.list.nameLoading"), loading: true }];
  });
}
