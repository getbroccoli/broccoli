import { CaretDown, Plus } from "@phosphor-icons/react";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@getbroccoli/web-sdk/ui";
import { useRef } from "react";

import { t } from "@/i18n";

import type { ResolvedListView } from "../personalListViews";
import type { usePersonalListViews } from "../usePersonalListViews";
import { ListViewChangedDot } from "./ListViewChangedDot";
import { ListViewFormPopover } from "./ListViewFormPopover";
import { ListViewMenu } from "./ListViewMenu";

type Props = { personal: ReturnType<typeof usePersonalListViews> };

/** The views on a phone: a dropdown named by the open view, then that view's "…" menu. */
export function ListViewPhoneMenu({ personal }: Props) {
  const { openTab, tabs, changed, changeView } = personal;
  const anchor = useRef<HTMLButtonElement>(null);
  const builtIn = tabs.filter(({ own }) => !own);
  const own = tabs.filter((tab) => tab.own);
  return (
    <ListViewFormPopover personal={personal} anchor={anchor}>
      <div className="flex min-w-0 items-center gap-1">
        <DropdownMenu>
          <DropdownMenuTrigger
            ref={anchor}
            render={<Button variant="secondary" className="h-11 min-w-0 shrink" />}
          >
            <span className="sr-only">{t("processes.list.views")}: </span>
            <span className="max-w-40 truncate">{openTab?.name}</span>
            {changed && <ListViewChangedDot />}
            <CaretDown aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-64 pb-0">
            <DropdownMenuRadioGroup value={openTab?.slug ?? ""} onValueChange={changeView}>
              {builtIn.map(phoneItem)}
              {builtIn.length > 0 && own.length > 0 && <DropdownMenuSeparator />}
              {own.map(phoneItem)}
            </DropdownMenuRadioGroup>
            {/* Stays at the bottom while a long list of views scrolls under it. */}
            <div className="sticky bottom-0 bg-popover pb-1">
              <DropdownMenuSeparator className="mt-0" />
              <DropdownMenuItem className="min-h-11" onClick={personal.openNewView}>
                <Plus aria-hidden />
                {t("processes.list.newViewEllipsis")}
              </DropdownMenuItem>
            </div>
          </DropdownMenuContent>
        </DropdownMenu>
        {openTab && (
          <ListViewMenu personal={personal} view={openTab} vertical className="size-11" />
        )}
      </div>
    </ListViewFormPopover>
  );
}

function phoneItem({ slug, name }: ResolvedListView) {
  return (
    <DropdownMenuRadioItem key={slug} value={slug} className="min-h-11" closeOnClick>
      <span className="truncate">{name}</span>
    </DropdownMenuRadioItem>
  );
}
