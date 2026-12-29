import { Plus } from "@phosphor-icons/react";
import { Button, cn, PopoverTrigger, Tabs, TabsList, TabsTab } from "@getbroccoli/web-sdk/ui";
import { type CSSProperties, useEffect, useRef } from "react";

import { t } from "@/i18n";

import { type ResolvedListView, splitListViewTabs } from "../personalListViews";
import { useListViewDrag } from "../useListViewDrag";
import type { usePersonalListViews } from "../usePersonalListViews";
import { ListViewFormPopover } from "./ListViewFormPopover";
import { ListViewMenu } from "./ListViewMenu";
import { ListViewMoreMenu } from "./ListViewMoreMenu";

type Props = { personal: ReturnType<typeof usePersonalListViews> };

/** The views as a strip of tabs, the open one holding its "…" menu; own ones reorder by dragging. */
export function ListViewTabs({ personal }: Props) {
  const { tabs, openTab, changeView, form, formOpen, moveState } = personal;
  const { stripRef, drag, moving, startDrag } = useListViewDrag(personal);
  const openTabRef = useRef<HTMLDivElement>(null);
  // A narrow strip scrolls: the open tab holds the view's menu, so it must be in sight.
  // scrollIntoView would also move the page down to a list below the fold.
  useEffect(() => {
    if (!stripRef.current || !openTabRef.current) return;
    const strip = stripRef.current.getBoundingClientRect();
    const tab = openTabRef.current.getBoundingClientRect();
    stripRef.current.scrollLeft +=
      Math.max(0, tab.right - strip.right) || Math.min(0, tab.left - strip.left);
  }, [openTab?.slug, moveState.position, stripRef]);
  const { builtIn, own, more } = splitListViewTabs(tabs);
  const inMore = more.some(({ slug }) => slug === openTab?.slug);
  const tabItem = (tab: ResolvedListView) => {
    const open = tab.slug === openTab?.slug;
    const rowId = tab.own ? tab.row?.id : undefined;
    const held = drag !== null && drag.id === rowId;
    const draggable = rowId !== undefined && moveState.ownCount > 1;
    return (
      <div
        key={tab.slug}
        ref={open ? openTabRef : undefined}
        data-list-view-id={rowId}
        style={rowId === undefined ? undefined : dragStyleOf(drag, rowId)}
        className={cn(
          "relative flex shrink-0 rounded-lg",
          moving && open && "bg-background shadow-xs",
          drag && !held && DRAG_NEIGHBOUR,
          held && "z-10 bg-background shadow-[0_4px_10px_rgba(32,28,23,.22)]",
        )}
      >
        <TabsTab
          value={tab.slug}
          variant="segmented"
          className={cn(
            "inline-flex items-center gap-1.5",
            open ? "pr-8" : "text-foreground/70 hover:text-foreground",
            draggable && "touch-pan-y",
            held && "cursor-grabbing",
          )}
          onPointerDown={draggable ? (event) => startDrag(event, rowId) : undefined}
          onClick={open ? () => changeView(tab.slug) : undefined}
        >
          <span className="max-w-60 truncate">{tab.name}</span>
        </TabsTab>
        {open && (
          <ListViewMenu
            personal={personal}
            view={tab}
            className="absolute top-px right-1 size-6 rounded-md"
          />
        )}
      </div>
    );
  };
  return (
    <ListViewFormPopover
      personal={personal}
      anchor={form?.mode === "rename" ? openTabRef : undefined}
    >
      <Tabs
        className="min-w-0"
        value={inMore ? "" : (openTab?.slug ?? "")}
        onValueChange={changeView}
      >
        <TabsList
          ref={stripRef}
          aria-label={t("processes.list.views")}
          variant="segmented"
          // The sliding background does not follow a tab that moves, so the open tab has its own.
          className={cn(
            moving &&
              "[&>[data-slot=tabs-indicator]]:opacity-0 [&>[data-slot=tabs-indicator]]:transition-none",
          )}
        >
          {builtIn.map(tabItem)}
          {builtIn.length > 0 && own.length > 0 && (
            <span aria-hidden className="mx-1 h-4 w-px shrink-0 self-center bg-foreground/15" />
          )}
          {own.map(tabItem)}
          {more.length > 0 && (
            <ListViewMoreMenu ref={openTabRef} personal={personal} views={more} />
          )}
        </TabsList>
      </Tabs>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="shrink-0"
            aria-label={t("processes.list.newView")}
            // The same popover renames, which is not this button's form.
            aria-expanded={formOpen && form?.mode === "new"}
          />
        }
      >
        <Plus aria-hidden />
      </PopoverTrigger>
    </ListViewFormPopover>
  );
}

const DRAG_NEIGHBOUR =
  "transition-transform duration-200 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none";

function dragStyleOf(
  drag: ReturnType<typeof useListViewDrag>["drag"],
  rowId: string,
): CSSProperties | undefined {
  if (!drag) return undefined;
  const x = drag.id === rowId ? drag.offset : (drag.shifts.get(rowId) ?? 0);
  return { transform: `translateX(${x}px)` };
}
