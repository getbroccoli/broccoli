import { Plus } from "@phosphor-icons/react";
import {
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Tabs,
  TabsList,
  TabsTab,
} from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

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
  const mode =
    visibility === "always"
      ? desktopViewport
        ? "desktop"
        : "mobile"
      : visibility === "desktop"
        ? desktopViewport
          ? "desktop"
          : null
        : desktopViewport
          ? null
          : "mobile";
  if (mode === null) return null;
  const desktopForm = personal.form?.anchor === "desktop" ? personal.form : null;
  const activeInMore = personal.moreTabs.some(({ slug }) => slug === activeSlug);
  const firstOwn = personal.shownTabs.find(({ own }) => own)?.slug;
  if (mode === "mobile") {
    return (
      <div className="min-w-0">
        <ListViewPhoneMenu personal={personal} activeSlug={activeSlug} />
        <ListViewDeleteDialog
          target={personal.deleteTarget}
          onCancel={personal.cancelDelete}
          onConfirm={() => void personal.confirmDelete()}
        />
      </div>
    );
  }
  return (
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
              {personal.shownTabs.map((tab) => (
                <TabsTab
                  key={tab.slug}
                  value={tab.slug}
                  variant="segmented"
                  className={tab.slug === firstOwn ? "ml-1.5" : undefined}
                  onClick={
                    tab.slug === activeSlug ? () => personal.changeView(tab.slug) : undefined
                  }
                >
                  {tab.name}
                </TabsTab>
              ))}
            </TabsList>
          </Tabs>
          {personal.moreTabs.length > 0 && (
            <ListViewMoreMenu
              tabs={personal.moreTabs}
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
  );
}
