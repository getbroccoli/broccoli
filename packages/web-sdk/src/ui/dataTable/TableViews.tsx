import { CaretDown } from "@phosphor-icons/react";

import { t } from "../../copy";
import { Button } from "../button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "../dropdown-menu";
import { Tabs, TabsList, TabsTab } from "../tabs";

import { splitViews } from "./splitViews";

type Props = {
  views: readonly View[];
  active: string;
  onChange: (slug: string) => void;
};

type View = { slug: string; name: string };

/** A table's views as segments; more than five show four and a "More…" menu naming the open one. */
export function TableViews({ views, active, onChange }: Props) {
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
