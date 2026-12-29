import { ArrowDown, ArrowUp, Columns } from "@phosphor-icons/react";

import { t } from "../../copy";
import { Button } from "../button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "../dropdown-menu";

import type { ColumnsState } from "./tableColumns";
import { TableToolbarButton } from "./TableToolbarButton";

interface Props {
  /** The columns in the order shown, with their headings. */
  columns: { id: string; header: string; visible: boolean }[];
  onChange: (state: ColumnsState) => void;
}

/** Lets a person choose which of a table's columns show and in what order. */
export function ColumnsMenu({ columns, onChange }: Props) {
  const change = (order: string[], hidden: Set<string>) => onChange({ order, hidden: [...hidden] });
  const hiddenIds = new Set(columns.filter(({ visible }) => !visible).map(({ id }) => id));
  const ids = columns.map(({ id }) => id);
  const move = (index: number, by: number) => {
    const order = [...ids];
    [order[index], order[index + by]] = [order[index + by]!, order[index]!];
    change(order, hiddenIds);
  };
  const toggle = (id: string, visible: boolean) => {
    const hidden = new Set(hiddenIds);
    if (visible) hidden.delete(id);
    else hidden.add(id);
    change(ids, hidden);
  };
  const shown = columns.filter(({ visible }) => visible).length;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<TableToolbarButton icon={<Columns aria-hidden />} label={t("table.columns")} />}
      />
      <DropdownMenuContent align="end" className="w-64">
        {columns.map(({ id, header, visible }, index) => (
          <div key={id} className="flex items-center">
            <DropdownMenuCheckboxItem
              className="flex-1"
              checked={visible}
              // The first column stays, so a table keeps the column that names its rows.
              disabled={index === 0 || (visible && shown === 1)}
              onCheckedChange={(checked) => toggle(id, checked)}
            >
              {header}
            </DropdownMenuCheckboxItem>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={t("table.moveUp", { name: header })}
              disabled={index === 0}
              onClick={() => move(index, -1)}
            >
              <ArrowUp />
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={t("table.moveDown", { name: header })}
              disabled={index === columns.length - 1}
              onClick={() => move(index, 1)}
            >
              <ArrowDown />
            </Button>
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
