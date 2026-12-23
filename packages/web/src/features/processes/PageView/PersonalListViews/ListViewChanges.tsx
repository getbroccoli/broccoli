import { CaretDown, Plus } from "@phosphor-icons/react";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@getbroccoli/web-sdk/ui";
import { useLayoutEffect, useRef } from "react";

import { t } from "@/i18n";

import type { usePersonalListViews } from "../usePersonalListViews";

type Props = { personal: ReturnType<typeof usePersonalListViews> };

/** What to do with the open view's unsaved changes; a built-in view saves them only as a new one. */
export function ListViewChanges({ personal }: Props) {
  const { openTab, form, resetView, saveView, openNewView } = personal;
  // A rename sends the stored filters too, so the two never save at once.
  const saving = personal.saving || Boolean(form?.busy);
  const barRef = useFocusOnOpenView();
  return (
    <div
      ref={barRef}
      className="order-last flex basis-full items-center gap-2 md:order-none md:basis-auto"
    >
      <span className="mr-auto text-sm text-muted-foreground md:hidden">
        {t("processes.list.viewNotSaved")}
      </span>
      <Button variant="ghost" className={TOUCH_TARGET} disabled={saving} onClick={resetView}>
        {t("processes.list.resetView")}
      </Button>
      {openTab?.own ? (
        <div className="flex">
          <Button
            variant="outline"
            className={`${TOUCH_TARGET} rounded-r-none`}
            disabled={saving}
            focusableWhenDisabled
            onClick={saveView}
          >
            {t("processes.list.saveView")}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="outline"
                  size="icon"
                  className="-ml-px size-11 rounded-l-none md:size-7"
                  disabled={saving}
                  aria-label={t("processes.list.saveOptions")}
                />
              }
            >
              <CaretDown aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-48">
              <DropdownMenuItem className="min-h-11 md:min-h-0" onClick={openNewView}>
                <Plus aria-hidden />
                {t("processes.list.saveAsNewViewEllipsis")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ) : (
        <Button variant="outline" className={TOUCH_TARGET} disabled={saving} onClick={openNewView}>
          {t("processes.list.saveAsNewView")}
        </Button>
      )}
    </div>
  );
}

/** Moves the keyboard from these buttons to the open view when they go away. */
function useFocusOnOpenView() {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const bar = ref.current;
    return () => {
      if (!bar?.contains(document.activeElement)) return;
      // The open view's tab, or the menu of views that names it.
      bar.parentElement
        ?.querySelector<HTMLElement>("[role=tab][aria-selected=true], button[aria-haspopup=menu]")
        ?.focus();
    };
  }, []);
  return ref;
}

const TOUCH_TARGET = "h-11 md:h-7 md:text-[0.8rem]";
