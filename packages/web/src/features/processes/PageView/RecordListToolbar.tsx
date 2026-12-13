import {
  Button,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  splitViews,
  Tabs,
  TabsList,
  TabsTab,
} from "@getbroccoli/web-sdk/ui";
import { CaretDown, Columns } from "@phosphor-icons/react";
import type { ReactNode } from "react";

import { t } from "@/i18n";

import { ListFilterChips } from "./ListFilterChips";
import { ListFilterPicker } from "./ListFilterPicker";
import type { ListField } from "./listField";
import type { listQueryOf, ListSearch } from "./listQueryOf";

type Props = {
  query: ReturnType<typeof listQueryOf<ListField>>;
  changeSearch: (patch: ListSearch) => void;
  actions?: ReactNode;
};

/** The controls and actions that belong to a record list. */
export function RecordListToolbar({ query, changeSearch, actions }: Props) {
  const {
    views,
    view,
    hasToolbarFilters,
    hasColumnMenu,
    allowedFields,
    defaultColumns,
    columns,
    viewerFilter,
    filterSlots,
  } = query;
  const visibleCount = allowedFields.filter(({ name }) => columns.includes(name)).length;
  const { shown, more, activeInMore } = splitViews(views, view ?? "");
  const changeView = (slug: string) => {
    if (slug !== view)
      changeSearch({ view: slug, sort: undefined, filter: undefined, columns: undefined });
  };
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
    <div className="flex min-w-0 flex-wrap items-center gap-2 empty:hidden">
      {views.length > 0 && (
        <div className="flex min-w-0 items-center gap-1">
          <Tabs className="min-w-0" value={activeInMore ? "" : view} onValueChange={changeView}>
            <TabsList aria-label={t("processes.list.views")} variant="segmented">
              {shown.map(({ name, slug }) => (
                <TabsTab key={slug} value={slug} variant="segmented">
                  {name}
                </TabsTab>
              ))}
            </TabsList>
          </Tabs>
          {more.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button type="button" variant={activeInMore ? "secondary" : "ghost"} size="sm" />
                }
              >
                {activeInMore
                  ? more.find(({ slug }) => slug === view)?.name
                  : t("processes.list.moreViews")}
                <CaretDown aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuRadioGroup value={view} onValueChange={changeView}>
                  {more.map(({ name, slug }) => (
                    <DropdownMenuRadioItem key={slug} value={slug} closeOnClick>
                      {name}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      )}
      {hasToolbarFilters && (
        <ListFilterPicker
          fields={allowedFields}
          disabled={viewerFilter.length >= filterSlots}
          onAdd={(condition) => changeSearch({ filter: [...viewerFilter, condition] })}
        />
      )}
      {hasColumnMenu && (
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
