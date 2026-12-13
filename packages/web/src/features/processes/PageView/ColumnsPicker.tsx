import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
  TableToolbarButton,
} from "@getbroccoli/web-sdk/ui";
import { Columns } from "@phosphor-icons/react";

import { t } from "@/i18n";

import type { RecordListToolbarList } from "./recordListToolbar";

type Props = { list: RecordListToolbarList };

/** The list's Columns menu, whose choice lives in the page address. */
export function ColumnsPicker({ list: { query, changeSearch } }: Props) {
  const { allowedFields, defaultColumns, columns } = query;
  const visibleCount = allowedFields.filter(({ name }) => columns.includes(name)).length;
  const toggleColumn = (name: string) => {
    const shown = new Set(columns);
    if (!shown.delete(name)) shown.add(name);
    const next = allowedFields.map((field) => field.name).filter((field) => shown.has(field));
    const isDefault =
      next.length === defaultColumns.length &&
      next.every((field, at) => field === defaultColumns[at]);
    changeSearch({ columns: isDefault ? undefined : next });
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <TableToolbarButton
            type="button"
            icon={<Columns aria-hidden />}
            label={t("processes.list.columns")}
          />
        }
      />
      <DropdownMenuContent align="end">
        {allowedFields.map(({ name, label }) => (
          <DropdownMenuCheckboxItem
            key={name}
            checked={columns.includes(name)}
            disabled={columns.includes(name) && visibleCount === 1}
            onCheckedChange={() => toggleColumn(name)}
          >
            {label}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
