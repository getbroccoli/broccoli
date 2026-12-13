import { DotsThree } from "@phosphor-icons/react";
import type { ReactNode } from "react";

import { t } from "../../copy";
import { Button } from "../button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "../dropdown-menu";

type Props = { children: ReactNode };

/** The toolbar's "…" menu, holding resets and other rarely used items. */
export function TableMenu({ children }: Props) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="ghost" size="icon" className="size-8" aria-label={t("table.menu")} />
        }
      >
        <DotsThree weight="bold" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
