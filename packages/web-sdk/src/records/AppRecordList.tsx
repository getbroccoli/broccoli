import { createContext, type ReactNode, use } from "react";

import type { RecordListProps } from "../pages";

export type AppRecordListProps = Pick<
  RecordListProps,
  | "recordType"
  | "columns"
  | "filter"
  | "order"
  | "views"
  | "toolbar"
  | "filterBar"
  | "optionalColumns"
  | "empty"
> & {
  /** Your module's id and a path that names this list: each person's views and columns are kept under them. */
  list: { moduleId: string; path: string };
  /** The address of a row's page, which its title links to. */
  hrefOf: (id: string) => string;
  onOpen: (id: string) => void;
  /** The list's own buttons, beside its views. */
  actions?: ReactNode;
  /** Rows the viewer can tick; `bulkActions` act on them. A new view or filter unticks every row. */
  selection?: {
    ids: readonly string[];
    onChange: (ids: string[]) => void;
    /** Whether a row can be ticked; with it the list offers no "Select all" beyond the rows on screen. */
    canSelect?: (id: string) => boolean;
  };
  bulkActions?: ReactNode;
  /** Draws a row's cell yourself, by its field or own column; a cell that draws nothing shows the field's value. */
  cells?: Readonly<Record<string, (id: string) => ReactNode>>;
  /** Columns no field of the record type fills, each before the field it names; they never sort or filter. */
  ownColumns?: readonly { name: string; label: string; before?: string }[];
  /** Hears the ids of the rows on screen each time they change, to read what your own cells need. */
  onRowsShown?: (ids: string[]) => void;
};

/** Provides the app's record list, so a module's own screen shows the same one as an app page. */
export const AppRecordListProvider = createContext<
  ((props: AppRecordListProps) => ReactNode) | null
>(null);

/**
 * The record list of app pages, for a module's own screen: its saved views, filters, groups, sort,
 * columns and exports. It keeps them in the address, so the page's `validateSearch` must let
 * `view`, `chips`, `q`, `sort`, `columns`, `group` and `folded` through.
 */
export function AppRecordList(props: AppRecordListProps) {
  const drawList = use(AppRecordListProvider);
  if (!drawList) throw new Error("A record list shows inside the app's record list provider");
  return drawList(props);
}
