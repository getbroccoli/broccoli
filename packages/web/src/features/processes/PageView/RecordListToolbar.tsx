import {
  Button,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
  Tabs,
  TabsList,
  TabsTab,
} from "@getbroccoli/web-sdk/ui";
import { Columns } from "@phosphor-icons/react";
import type { ReactNode } from "react";

import { t } from "@/i18n";

import { ListFilterChips } from "./ListFilterChips";
import { ListFilterPicker } from "./ListFilterPicker";
import type { ListField } from "./listField";
import type { listQueryOf, ListSearch } from "./listQueryOf";

type Props = {
  query: ReturnType<typeof listQueryOf<ListField>>;
  changeSearch: (patch: ListSearch) => void;
  hasOptionalColumns: boolean;
  actions?: ReactNode;
};

/** The controls and actions that belong to a record list. */
export function RecordListToolbar({ query, changeSearch, hasOptionalColumns, actions }: Props) {
  const {
    views,
    view,
    hasToolbar,
    allowedFields,
    defaultColumns,
    columns,
    viewerFilter,
    filterSlots,
  } = query;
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
    <div className="flex w-full min-w-0 flex-wrap items-center gap-2">
      {views.length > 0 && (
        <Tabs
          className="min-w-0"
          value={view}
          onValueChange={(slug: string) => {
            if (slug !== view)
              changeSearch({ view: slug, sort: undefined, filter: undefined, columns: undefined });
          }}
        >
          <TabsList aria-label={t("processes.list.views")} variant="segmented">
            {views.map(({ name, slug }) => (
              <TabsTab key={slug} value={slug} variant="segmented">
                {name}
              </TabsTab>
            ))}
          </TabsList>
        </Tabs>
      )}
      {hasToolbar && (
        <ListFilterPicker
          fields={allowedFields}
          disabled={viewerFilter.length >= filterSlots}
          onAdd={(condition) => changeSearch({ filter: [...viewerFilter, condition] })}
        />
      )}
      {hasToolbar && hasOptionalColumns && (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button type="button" variant="outline" size="sm" />}>
            <Columns aria-hidden />
            {t("processes.list.columns")}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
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
      )}
      {viewerFilter.length > 0 && (
        <ListFilterChips
          filters={viewerFilter}
          fields={allowedFields}
          onRemove={(at) => {
            const filter = viewerFilter.filter((_, index) => index !== at);
            changeSearch({ filter: filter.length > 0 ? filter : undefined });
          }}
        />
      )}
      {actions && (
        <div className="ml-auto flex flex-wrap justify-end gap-2 empty:hidden">{actions}</div>
      )}
    </div>
  );
}
