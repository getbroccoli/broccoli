import { DotsThree } from "@phosphor-icons/react";
import type { ReactNode } from "react";

import { t } from "../../copy";
import { Button } from "../button";
import { cn } from "../class-names";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "../dropdown-menu";

import { TOUCH_ROWS } from "./touchRows";

type Props = { children: ReactNode };

/** The toolbar's "…" menu, holding resets and other rarely used items. */
export function TableMenu({ children }: Props) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="size-11 md:size-8"
            aria-label={t("table.menu")}
          />
        }
      >
        <DotsThree weight="bold" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={cn("w-58", TOUCH_ROWS)}>
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
