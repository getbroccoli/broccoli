import { Popover, PopoverContent, PopoverTitle } from "@getbroccoli/web-sdk/ui";
import type { ReactNode, RefObject } from "react";

import { t } from "@/i18n";

import type { usePersonalListViews } from "../usePersonalListViews";
import { ListViewForm } from "./ListViewForm";

type Props = {
  personal: ReturnType<typeof usePersonalListViews>;
  /** What the form opens at and returns focus to, when that is not the popover's trigger. */
  anchor?: RefObject<HTMLElement | null>;
  /** The controls around the form; a `PopoverTrigger` among them opens New view. */
  children: ReactNode;
};

/** The popover holding the New view and Rename view form. */
export function ListViewFormPopover({ personal, anchor, children }: Props) {
  const { form, formOpen } = personal;
  return (
    <Popover
      open={formOpen}
      onOpenChange={(open) => (open ? personal.openNewView() : personal.closeForm())}
    >
      {children}
      <PopoverContent
        align="start"
        anchor={anchor}
        sideOffset={anchor ? 8 : 4}
        finalFocus={anchor && (() => menuButtonOf(anchor.current))}
        className="w-72 max-w-[calc(100vw-2rem)] p-4"
      >
        {form && (
          <>
            <PopoverTitle className="font-semibold">
              {t(form.mode === "new" ? "processes.list.newView" : "processes.list.renameViewTitle")}
            </PopoverTitle>
            <ListViewForm personal={personal} form={form} />
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** The "…" button of the renamed view's tab, or the phone's views button itself. */
function menuButtonOf(anchor: HTMLElement | null): HTMLElement | null {
  return anchor?.querySelector<HTMLElement>("button[aria-haspopup=menu]:last-of-type") ?? anchor;
}
