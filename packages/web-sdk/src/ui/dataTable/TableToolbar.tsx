import { ArrowsDownUp, CaretDown, DotsThree, Lightning } from "@phosphor-icons/react";
import type { ComponentProps, ReactNode } from "react";

import { t } from "../../copy";
import { Button } from "../button";
import { cn } from "../class-names";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../dropdown-menu";
import { Tabs, TabsList, TabsTab } from "../tabs";

import type { DataTableSort } from "./SortableHeader";
import { splitViews } from "./splitViews";

/** A ghost toolbar button whose label hides under 900px, leaving its icon and accessible name. */
export function TableToolbarButton({
  icon,
  label,
  children,
  ...props
}: ComponentProps<typeof Button> & { icon: ReactNode; label: string }) {
  return (
    <Button variant="ghost" size="sm" aria-label={label} className="h-8" {...props}>
      {icon}
      <span className="max-[900px]:hidden">{children ?? label}</span>
    </Button>
  );
}

/** The table's "Filter…" field as a pill, which opens its filter menu. */
export function FilterPillButton({
  label,
  className,
  ...props
}: ComponentProps<typeof Button> & { label: string }) {
  return (
    <Button
      variant="outline"
      className={cn(
        "h-8 w-[260px] max-w-full justify-start gap-2 rounded-full px-3 font-normal text-muted-foreground",
        className,
      )}
      {...props}
    >
      <Lightning weight="fill" className="text-primary" aria-hidden />
      {label}
    </Button>
  );
}

type View = { slug: string; name: string };

/** A table's views as segments; more than five show four and a "More…" menu naming the open one. */
export function TableViews({
  views,
  active,
  onChange,
}: {
  views: readonly View[];
  active: string;
  onChange: (slug: string) => void;
}) {
  const { shown, more, activeInMore } = splitViews(views, active);
  return (
    <div className="flex min-w-0 items-center gap-1">
      <Tabs className="min-w-0" value={activeInMore ? "" : active} onValueChange={onChange}>
        <TabsList aria-label={t("table.views")} variant="segmented">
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
              <Button
                type="button"
                variant={activeInMore ? "secondary" : "ghost"}
                size="sm"
                className="min-w-0"
              />
            }
          >
            <span className="max-w-40 truncate">
              {activeInMore ? more.find(({ slug }) => slug === active)?.name : t("table.moreViews")}
            </span>
            <CaretDown aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuRadioGroup value={active} onValueChange={onChange}>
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
  );
}

/** "Sort · 1": the sortable columns, and which way the table sorts by the chosen one. */
export function SortMenu<SortKey extends string>({
  columns,
  sort,
  onSortChange,
}: {
  columns: readonly { sortKey: SortKey; header: string }[];
  sort: DataTableSort<SortKey>;
  onSortChange: (sort: DataTableSort<SortKey>) => void;
}) {
  const sorted = columns.some(({ sortKey }) => sortKey === sort.key);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<TableToolbarButton icon={<ArrowsDownUp aria-hidden />} label={t("table.sort")} />}
      >
        {sorted ? t("table.sortedBy", { count: "1" }) : t("table.sort")}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuRadioGroup
          value={sorted ? sort.key : ""}
          onValueChange={(key: SortKey) =>
            onSortChange({ key, direction: sort.key === key ? sort.direction : "asc" })
          }
        >
          {columns.map(({ sortKey, header }) => (
            <DropdownMenuRadioItem key={sortKey} value={sortKey}>
              {header}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup
          value={sorted ? sort.direction : ""}
          onValueChange={(direction: DataTableSort["direction"]) =>
            onSortChange({ key: sort.key, direction })
          }
        >
          {(["asc", "desc"] as const).map((direction) => (
            <DropdownMenuRadioItem key={direction} value={direction} disabled={!sorted}>
              {t(direction === "asc" ? "table.ascending" : "table.descending")}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The toolbar's "…" menu, holding resets and other rarely used items. */
export function TableMenu({ children }: { children: ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="ghost" size="icon" className="size-8" aria-label={t("table.menu")} />
        }
      >
        <DotsThree weight="bold" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * One compact toolbar row: views and the filter field on the left; Sort, Columns, the caller's
 * own buttons, a divider and the "…" menu on the right; filter chips as the only second line.
 */
export function TableToolbar({
  start,
  end,
  menu,
  className,
}: {
  start?: ReactNode;
  end?: ReactNode;
  /** The "…" menu's items; no menu without them. */
  menu?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      {start}
      {(end || menu) && (
        <div className="ml-auto flex items-center gap-0.5">
          {end}
          {menu && (
            <>
              <span aria-hidden className="mx-1 h-5 w-px bg-border" />
              <TableMenu>{menu}</TableMenu>
            </>
          )}
        </div>
      )}
    </div>
  );
}
