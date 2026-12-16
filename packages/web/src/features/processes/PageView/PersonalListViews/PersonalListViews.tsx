import { DotsSixVertical, Plus } from "@phosphor-icons/react";
import {
  Button,
  cn,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Tabs,
  TabsList,
  TabsTab,
} from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { useListViewDrag } from "../useListViewDrag";
import { type ResolvedListView, splitListViewTabs } from "../personalListViews";
import type { usePersonalListViews } from "../usePersonalListViews";
import { useIsDesktop } from "../useIsDesktop";
import { ListViewDeleteDialog } from "./ListViewDeleteDialog";
import { ListViewForm } from "./ListViewForm";
import { ListViewMoreMenu } from "./ListViewMoreMenu";
import { ListViewPhoneMenu } from "./ListViewPhoneMenu";

type Props = {
  personal: ReturnType<typeof usePersonalListViews>;
  activeSlug: string | null;
  /** Which breakpoints this toolbar instance is visible at. */
  visibility: "desktop" | "mobile" | "always";
};

/** A list's module and personal views as desktop tabs and a phone dropdown. */
export function PersonalListViews({ personal, activeSlug, visibility }: Props) {
  const desktopViewport = useIsDesktop();
  const mode = breakpointMode(visibility, desktopViewport);
  const { draggingId, previewOrder, startDrag } = useListViewDrag(personal);
  if (mode === null) return null;
  const desktopForm = personal.form?.anchor === "desktop" ? personal.form : null;
  const split = splitListViewTabs(
    previewOrder ? tabsWithPreviewOrder(personal.tabs, previewOrder) : personal.tabs,
  );
  const { shown: shownTabs, more: moreTabs } = split;
  const activeInMore = moreTabs.some(({ slug }) => slug === activeSlug);
  const firstOwn = shownTabs.find(({ own }) => own)?.slug;
  return (
    <>
      <span className="sr-only" role="status" aria-live="polite">
        {personal.reorderStatus}
      </span>
      {mode === "mobile" ? (
        <div className="min-w-0">
          <ListViewPhoneMenu personal={personal} activeSlug={activeSlug} />
          <ListViewDeleteDialog
            target={personal.deleteTarget}
            onCancel={personal.cancelDelete}
            onConfirm={() => void personal.confirmDelete()}
          />
        </div>
      ) : (
        <div className="flex min-w-0 max-w-full items-center gap-1">
          <div className="hidden min-w-0 items-center gap-1 md:flex">
            <Popover
              open={desktopForm !== null}
              onOpenChange={(open) => {
                if (!open) personal.closeForm();
              }}
            >
              <Tabs
                className="min-w-0"
                value={activeInMore ? "" : (activeSlug ?? "")}
                onValueChange={personal.changeView}
              >
                <TabsList aria-label={t("processes.list.views")} variant="segmented">
                  {shownTabs.map((tab) => {
                    const rowId = tab.own ? tab.row?.id : undefined;
                    const dragging = rowId !== undefined && draggingId === rowId;
                    return (
                      <TabsTab
                        key={tab.slug}
                        value={tab.slug}
                        variant="segmented"
                        className={cn(
                          tab.slug === firstOwn && "ml-1.5",
                          tab.own && "inline-flex items-center gap-0.5",
                          dragging && LIFTED_TAB_CLASSES,
                        )}
                        onClick={
                          tab.slug === activeSlug ? () => personal.changeView(tab.slug) : undefined
                        }
                      >
                        {rowId !== undefined && (
                          <span
                            aria-hidden
                            data-list-view-grip-id={rowId}
                            className={cn(
                              "inline-flex h-6 w-4 cursor-grab touch-none items-center justify-center rounded text-muted-foreground",
                              dragging && "cursor-grabbing",
                            )}
                            onPointerDown={(event) => startDrag(event, rowId)}
                            onClick={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                            }}
                          >
                            <DotsSixVertical size={14} aria-hidden />
                          </span>
                        )}
                        {tab.name}
                      </TabsTab>
                    );
                  })}
                </TabsList>
              </Tabs>
              {moreTabs.length > 0 && (
                <ListViewMoreMenu
                  tabs={moreTabs}
                  activeSlug={activeSlug}
                  onChange={personal.changeView}
                />
              )}
              <PopoverTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="px-2"
                    aria-label={t("processes.list.newView")}
                    onClick={() =>
                      desktopForm ? personal.closeForm() : personal.openNewView("desktop")
                    }
                  />
                }
              >
                <Plus aria-hidden />
              </PopoverTrigger>
              <PopoverContent
                align="start"
                className="w-72"
                aria-label={
                  desktopForm?.mode === "rename"
                    ? t("processes.list.renameViewTitle")
                    : t("processes.list.newView")
                }
              >
                {desktopForm && (
                  <ListViewForm
                    form={desktopForm}
                    onNameChange={personal.setFormName}
                    onSubmit={() => void personal.submitForm()}
                    onCancel={personal.closeForm}
                  />
                )}
              </PopoverContent>
            </Popover>
          </div>
          <ListViewDeleteDialog
            target={personal.deleteTarget}
            onCancel={personal.cancelDelete}
            onConfirm={() => void personal.confirmDelete()}
          />
        </div>
      )}
    </>
  );
}

const LIFTED_TAB_CLASSES =
  "relative z-10 opacity-80 shadow-sm ring-2 ring-ring/40 motion-safe:transition-shadow motion-safe:duration-150 motion-reduce:transition-none";

function breakpointMode(
  visibility: Props["visibility"],
  desktopViewport: boolean,
): "desktop" | "mobile" | null {
  if (visibility === "always") return desktopViewport ? "desktop" : "mobile";
  if (visibility === "desktop") return desktopViewport ? "desktop" : null;
  return desktopViewport ? null : "mobile";
}

function tabsWithPreviewOrder(
  tabs: readonly ResolvedListView[],
  previewOrder: readonly string[],
): ResolvedListView[] {
  const ownById = new Map(
    tabs.flatMap((tab) => (tab.own && tab.row ? [[tab.row.id, tab] as const] : [])),
  );
  const orderedOwn: ResolvedListView[] = [];
  for (const id of previewOrder) {
    const tab = ownById.get(id);
    if (!tab) continue;
    orderedOwn.push(tab);
    ownById.delete(id);
  }
  const moduleTabs = tabs.filter(({ own }) => !own);
  const restOwn = tabs.filter(({ own, row }) => own && row && ownById.has(row.id));
  return [...moduleTabs, ...orderedOwn, ...restOwn];
}
