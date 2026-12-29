import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
  TableToolbarButton,
} from "@getbroccoli/web-sdk/ui";
import { Columns } from "@phosphor-icons/react";

import { t } from "@/i18n";

import { toggledColumns } from "./listQueryOf";
import type { RecordListToolbarList } from "./recordListToolbar";

type Props = { list: RecordListToolbarList };

/** The list's Columns menu, whose choice lives in the page address. */
export function ColumnsPicker({ list: { query, changeSearch } }: Props) {
  const { allowedFields, defaultColumns, columns } = query;
  const visibleCount = allowedFields.filter(({ name }) => columns.includes(name)).length;
  const toggleColumn = (name: string) =>
    changeSearch({ columns: toggledColumns(columns, name, defaultColumns) });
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
      <DropdownMenuContent align="end" className="w-56">
        {allowedFields.map(({ name, label }) => (
          <DropdownMenuCheckboxItem
            key={name}
            className="min-h-11 md:min-h-0"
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
