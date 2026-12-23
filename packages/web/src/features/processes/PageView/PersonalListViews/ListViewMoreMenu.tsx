import { CaretDown } from "@phosphor-icons/react";
import {
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@getbroccoli/web-sdk/ui";
import type { Ref } from "react";

import { t } from "@/i18n";

import type { usePersonalListViews } from "../usePersonalListViews";
import type { ResolvedListView } from "../personalListViews";
import { ListViewChangedDot } from "./ListViewChangedDot";
import { ListViewMenu } from "./ListViewMenu";

type Props = {
  personal: ReturnType<typeof usePersonalListViews>;
  /** The views that have no tab of their own. */
  views: readonly ResolvedListView[];
  /** Holds this item while the open view is in it. */
  ref: Ref<HTMLDivElement>;
};

/** The strip's last item: a menu of the views past the first three own ones, named by the open one. */
export function ListViewMoreMenu({ personal, views, ref }: Props) {
  const open = views.find(({ slug }) => slug === personal.openTab?.slug);
  return (
    <div
      ref={open ? ref : undefined}
      className={cn("flex shrink-0 rounded-lg", open && "bg-background shadow-xs")}
    >
      <DropdownMenu>
        <DropdownMenuTrigger
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg px-3 text-sm font-medium whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            !open && "text-foreground/70 hover:text-foreground",
          )}
        >
          {open && personal.changed && <ListViewChangedDot />}
          <span className="max-w-40 truncate">
            {open?.name ?? t("processes.list.hiddenViews", { count: String(views.length) })}
          </span>
          <CaretDown size={12} aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-50" sideOffset={8}>
          <DropdownMenuRadioGroup value={open?.slug ?? ""} onValueChange={personal.changeView}>
            {views.map(({ name, slug }) => (
              <DropdownMenuRadioItem key={slug} value={slug} closeOnClick>
                <span className="truncate">{name}</span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {open && <ListViewMenu personal={personal} view={open} className="mr-1 size-6 self-center" />}
    </div>
  );
}
