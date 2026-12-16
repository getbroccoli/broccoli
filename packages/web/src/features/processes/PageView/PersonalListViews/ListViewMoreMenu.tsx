import { CaretDown } from "@phosphor-icons/react";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { ResolvedListView } from "../personalListViews";

type Props = {
  tabs: readonly ResolvedListView[];
  activeSlug: string | null;
  onChange: (slug: string) => void;
};

/** Own views past the first three, in a menu naming the open view when it is inside. */
export function ListViewMoreMenu({ tabs, activeSlug, onChange }: Props) {
  const active = tabs.find(({ slug }) => slug === activeSlug);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant={active ? "secondary" : "ghost"}
            size="sm"
            className="min-w-0"
          />
        }
      >
        <span className="max-w-40 truncate">
          {active ? active.name : t("processes.list.moreViews")}
        </span>
        <CaretDown aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuRadioGroup value={activeSlug ?? ""} onValueChange={onChange}>
          {tabs.map(({ name, slug }) => (
            <DropdownMenuRadioItem key={slug} value={slug} closeOnClick>
              {name}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
