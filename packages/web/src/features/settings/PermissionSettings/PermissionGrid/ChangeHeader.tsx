import { t } from "@/i18n";

import type { RecordAction } from "../profileGrid";
import type { Column } from "./GridRow";

/** The columns the first header row groups under CHANGE. */
const CHANGE_ACTIONS: readonly RecordAction[] = ["create", "update", "delete"];

type Props = { columns: readonly Column[] };

/** The editable grid's first header row: CHANGE over Add, Edit and Delete and underlined, as the boards show it; read-only grids keep one header row. */
export function ChangeHeader({ columns }: Props) {
  const first = columns.findIndex(({ action }) => CHANGE_ACTIONS.includes(action));
  const last = columns.findLastIndex(({ action }) => CHANGE_ACTIONS.includes(action));
  if (first === -1) return null;
  return (
    <tr>
      <th scope="col" className="py-1" aria-hidden />
      {columns.slice(0, first).map(({ action }) => (
        <th key={action} scope="col" className="py-1" aria-hidden />
      ))}
      <th
        scope="col"
        colSpan={last - first + 1}
        className="border-b border-border px-3 py-1 text-center font-medium"
      >
        {t("settings.permissions.column.change")}
      </th>
      {columns.slice(last + 1).map(({ action }) => (
        <th key={action} scope="col" className="py-1" aria-hidden />
      ))}
      <th scope="col" className="py-1" aria-hidden />
    </tr>
  );
}
